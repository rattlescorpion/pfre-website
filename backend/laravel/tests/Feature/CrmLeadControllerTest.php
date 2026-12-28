<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\Api\Website\CrmLeadController;
use App\Http\Controllers\LeadController;
use App\Services\Crm\CrmLeadWriteService;
use App\Services\Shared\CacheService;
use App\Repositories\Neon\CrmLeadRepository;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class CrmLeadControllerTest extends TestCase
{
    private const ORG_A = '00000000-0000-4000-8000-000000000001';
    private const ORG_B = '00000000-0000-4000-8000-000000000004';

    protected function setUp(): void
    {
        parent::setUp();
        config(['cache.default' => 'array']);
        Cache::flush();
        Schema::dropIfExists('pfre_crm_lead_activity');
        Schema::dropIfExists('pfre_crm_leads');

        Schema::create('pfre_crm_leads', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('name');
            $table->string('phone');
            $table->string('email')->nullable();
            $table->string('intent')->default('buy');
            $table->string('locality')->nullable();
            $table->string('budget')->nullable();
            $table->string('stage')->default('new');
            $table->string('source')->default('manual');
            $table->date('follow_up_at')->nullable();
            $table->timestampTz('follow_up_at_time')->nullable();
            $table->text('notes')->nullable();
            $table->unsignedBigInteger('assigned_team_member_id')->nullable();
            $table->string('created_by')->nullable();
            $table->string('updated_by')->nullable();
            $table->timestamps();
            $table->timestampTz('deleted_at')->nullable();
            $table->json('legacy_payload')->default('{}');
        });

        Schema::create('pfre_crm_lead_activity', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->string('lead_id');
            $table->uuid('organization_id');
            $table->string('event_type');
            $table->text('description');
            $table->string('actor_email')->nullable();
            $table->json('event_data')->default('{}');
            $table->timestampTz('created_at')->useCurrent();
        });
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('pfre_crm_lead_activity');
        Schema::dropIfExists('pfre_crm_leads');
        parent::tearDown();
    }

    private function makeRequest(string $method, string $uri, array $payload = [], string $organizationId = self::ORG_A): array
    {
        $request = Request::create($uri, $method, $payload);
        $request->attributes->set('website_tenant', [
            'organization_id' => $organizationId,
            'user_id' => 'user-pfre-owner',
            'email' => 'propertyfinderre@gmail.com',
        ]);
        return [$request, new TenantContext($request)];
    }

    public function test_create_update_and_soft_delete_are_tenant_scoped_and_audited(): void
    {
        $controller = app(CrmLeadController::class);
        [$request, $tenant] = $this->makeRequest('POST', '/api/website/v1/crm/leads', [
            'name' => 'Test Buyer',
            'phone' => '+919876543210',
            'intent' => 'buy',
            'locality' => 'Malad West',
            'stage' => 'new',
            'source' => 'website_form',
        ]);
        $created = $controller->store($request, $tenant);
        $this->assertSame(201, $created->getStatusCode());
        $lead = $created->getData(true)['data'];
        $this->assertSame(self::ORG_A, DB::table('pfre_crm_leads')->where('id', $lead['id'])->value('organization_id'));
        $this->assertSame('Test Buyer', $lead['name']);

        [$updateRequest, $updateTenant] = $this->makeRequest('PATCH', '/api/website/v1/crm/leads/'.$lead['id'], ['stage' => 'contacted']);
        $updated = $controller->update($updateRequest, $lead['id'], $updateTenant);
        $this->assertSame(200, $updated->getStatusCode());
        $this->assertSame('contacted', $updated->getData(true)['data']['stage']);

        [$deleteRequest, $deleteTenant] = $this->makeRequest('DELETE', '/api/website/v1/crm/leads/'.$lead['id']);
        $deleted = $controller->destroy($deleteRequest, $lead['id'], $deleteTenant);
        $this->assertSame(200, $deleted->getStatusCode());
        $this->assertNotNull(DB::table('pfre_crm_leads')->where('id', $lead['id'])->value('deleted_at'));
        $this->assertSame(3, DB::table('pfre_crm_lead_activity')->where('lead_id', $lead['id'])->count());
    }


    public function test_follow_up_datetime_is_saved_as_an_instant_and_indian_calendar_date(): void
    {
        $controller = app(CrmLeadController::class);
        [$request, $tenant] = $this->makeRequest('POST', '/api/website/v1/crm/leads', [
            'name' => 'Date Time Lead',
            'phone' => '+919876543210',
            'follow_up_at_time' => '2026-12-01T15:30:00+05:30',
        ]);

        $created = $controller->store($request, $tenant);
        $this->assertSame(201, $created->getStatusCode());
        $lead = $created->getData(true)['data'];

        $this->assertSame('2026-12-01', $lead['follow_up_at']);
        $this->assertNotNull($lead['follow_up_at_time']);
        $stored = DB::table('pfre_crm_leads')->where('id', $lead['id'])->first();
        $this->assertSame('2026-12-01', $stored->follow_up_at);
        $this->assertSame('2026-12-01 10:00:00', substr((string) $stored->follow_up_at_time, 0, 19));

        [$updateRequest, $updateTenant] = $this->makeRequest('PATCH', '/api/website/v1/crm/leads/'.$lead['id'], [
            'follow_up_at_time' => null,
        ]);
        $updated = $controller->update($updateRequest, $lead['id'], $updateTenant);
        $this->assertSame(200, $updated->getStatusCode());
        $this->assertNull($updated->getData(true)['data']['follow_up_at_time']);
        $this->assertNull(DB::table('pfre_crm_leads')->where('id', $lead['id'])->value('follow_up_at_time'));
    }

    public function test_lead_reads_expose_only_the_allowlisted_shareable_listing_text_from_legacy_payload(): void
    {
        DB::table('pfre_crm_leads')->insert([
            'id' => 'shareable-listing-lead',
            'organization_id' => self::ORG_A,
            'name' => 'Private Owner',
            'phone' => '+919000000000',
            'intent' => 'other',
            'locality' => 'Malad West',
            'stage' => 'new',
            'source' => 'manual',
            'legacy_payload' => json_encode([
                'private_owner' => ['full_name' => 'Do Not Expose', 'mobile' => '+919999999999'],
                'private_unit_details' => ['unit_internal' => ['flat_number' => '1602', 'floor' => '16th Floor', 'wing' => 'B Wing']],
                'shareable_listing' => ['text' => 'MOVE-IN-MALAD | 2 BHK | 700 sq. ft. carpet'],
            ], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        [$request, $tenant] = $this->makeRequest('GET', '/api/website/v1/crm/leads');
        $repository = new CrmLeadRepository($tenant);
        $lead = $repository->find('shareable-listing-lead');

        $this->assertSame('MOVE-IN-MALAD | 2 BHK | 700 sq. ft. carpet', $lead['shareable_listing_text']);
        $this->assertArrayNotHasKey('legacy_payload', $lead);
        $this->assertArrayNotHasKey('private_owner', $lead);
        $this->assertArrayNotHasKey('private_unit_details', $lead);
    }

    public function test_a_different_organization_cannot_update_or_delete_a_lead(): void
    {
        $controller = app(CrmLeadController::class);
        [$request, $tenant] = $this->makeRequest('POST', '/api/website/v1/crm/leads', [
            'name' => 'Tenant A Lead',
            'phone' => '+919876543210',
        ]);
        $leadId = $controller->store($request, $tenant)->getData(true)['data']['id'];

        [$updateRequest, $otherTenant] = $this->makeRequest('PATCH', '/api/website/v1/crm/leads/'.$leadId, ['stage' => 'closed'], self::ORG_B);
        $this->assertSame(404, $controller->update($updateRequest, $leadId, $otherTenant)->getStatusCode());

        [$deleteRequest, $otherDeleteTenant] = $this->makeRequest('DELETE', '/api/website/v1/crm/leads/'.$leadId, [], self::ORG_B);
        $this->assertSame(404, $controller->destroy($deleteRequest, $leadId, $otherDeleteTenant)->getStatusCode());
        $this->assertNull(DB::table('pfre_crm_leads')->where('id', $leadId)->value('deleted_at'));
    }

    public function test_web_lead_form_uses_the_shared_writer_and_records_activity(): void
    {
        $request = Request::create('/crm/leads', 'POST', [
            'name' => 'Web Form Buyer',
            'phone' => '+919876543210',
            'intent' => 'buy',
            'budget_min' => '5000000',
            'budget_max' => '7500000',
            'preferred_location' => 'Malad West',
            'stage' => 'new',
        ]);
        $request->attributes->set('website_tenant', [
            'organization_id' => self::ORG_A,
            'user_id' => 'user-pfre-owner',
            'email' => 'propertyfinderre@gmail.com',
        ]);
        $tenant = new TenantContext($request);

        $response = app(LeadController::class)->store(
            $request,
            $tenant,
            app(CrmLeadWriteService::class)
        );

        $this->assertSame(302, $response->getStatusCode());
        $lead = DB::table('pfre_crm_leads')->where('organization_id', self::ORG_A)->first();
        $this->assertNotNull($lead);
        $this->assertSame('Web Form Buyer', $lead->name);
        $this->assertSame('5000000 - 7500000', $lead->budget);
        $this->assertSame('Malad West', $lead->locality);
        $this->assertSame(1, DB::table('pfre_crm_lead_activity')->where('lead_id', $lead->id)->count());
        $this->assertSame('created', DB::table('pfre_crm_lead_activity')->where('lead_id', $lead->id)->value('event_type'));
    }


    public function test_owner_lead_workspace_lists_shows_updates_and_archives_only_its_tenant_records(): void
    {
        $controller = app(LeadController::class);
        [$createRequest, $tenant] = $this->makeRequest('POST', '/crm/leads', [
            'name' => 'Workspace Lead',
            'phone' => '+919876543210',
            'intent' => 'buy',
            'stage' => 'new',
            'source' => 'referral',
            'preferred_location' => 'Malad West',
            'notes' => 'Call after 6 PM',
        ]);
        $controller->store($createRequest, $tenant, app(CrmLeadWriteService::class));
        $leadId = DB::table('pfre_crm_leads')->where('organization_id', self::ORG_A)->value('id');
        $repository = new CrmLeadRepository($tenant);

        [$listRequest] = $this->makeRequest('GET', '/crm/leads?search=Workspace');
        $list = $controller->index($listRequest, $repository);
        $this->assertSame('leads.index', $list->name());
        $this->assertCount(1, $list->getData()['leads']);
        $this->assertSame('Workspace Lead', $list->getData()['leads']->first()->name);

        $detail = $controller->show($leadId, $repository);
        $this->assertSame('Workspace Lead', $detail->getData()['lead']['name']);
        $this->assertCount(1, $detail->getData()['activity']);

        $edit = $controller->edit($leadId, $repository);
        $this->assertSame($leadId, $edit->getData()['lead']['id']);

        [$updateRequest, $updateTenant] = $this->makeRequest('PATCH', '/crm/leads/'.$leadId, [
            'stage' => 'contacted',
            'notes' => 'Spoke to customer',
        ]);
        $updated = $controller->update($updateRequest, $leadId, $updateTenant, app(CrmLeadWriteService::class));
        $this->assertSame(302, $updated->getStatusCode());
        $this->assertSame('contacted', DB::table('pfre_crm_leads')->where('id', $leadId)->value('stage'));

        [$archiveRequest, $archiveTenant] = $this->makeRequest('DELETE', '/crm/leads/'.$leadId);
        $archived = $controller->archive($archiveRequest, $leadId, $archiveTenant, app(CrmLeadWriteService::class));
        $this->assertSame(302, $archived->getStatusCode());
        $this->assertNotNull(DB::table('pfre_crm_leads')->where('id', $leadId)->value('deleted_at'));

        [$otherRequest] = $this->makeRequest('GET', '/crm/leads', [], self::ORG_B);
        $otherRepository = new CrmLeadRepository(new TenantContext($otherRequest));
        $this->assertCount(0, $controller->index($otherRequest, $otherRepository)->getData()['leads']);
    }

    public function test_crm_lead_create_update_and_archive_invalidate_only_the_current_tenant_cache_group(): void
    {
        $cache = new CacheService();
        $loaderCalls = 0;
        $loader = function () use (&$loaderCalls): int { return ++$loaderCalls; };

        $this->assertSame(1, $cache->rememberForTenant(self::ORG_A, 'crm_leads', 'index', 60, $loader));
        $this->assertSame(2, $cache->rememberForTenant(self::ORG_B, 'crm_leads', 'index', 60, $loader));

        $service = app(CrmLeadWriteService::class);
        [$request, $tenant] = $this->makeRequest('POST', '/api/website/v1/crm/leads', [
            'name' => 'Cache Lead',
            'phone' => '+919876543210',
        ]);
        $lead = $service->create($tenant, ['name' => 'Cache Lead', 'phone' => '+919876543210']);
        $this->assertSame(5, $cache->rememberForTenant(self::ORG_A, 'crm_leads', 'index', 60, $loader));
        $this->assertSame(2, $cache->rememberForTenant(self::ORG_B, 'crm_leads', 'index', 60, $loader));

        $service->update($tenant, $lead->id, ['stage' => 'contacted']);
        $this->assertSame(3, $cache->rememberForTenant(self::ORG_A, 'crm_leads', 'index', 60, $loader));

        $service->archive($tenant, $lead->id);
        $this->assertSame(4, $cache->rememberForTenant(self::ORG_A, 'crm_leads', 'index', 60, $loader));
        $this->assertSame(2, $cache->rememberForTenant(self::ORG_B, 'crm_leads', 'index', 60, $loader));
    }


}

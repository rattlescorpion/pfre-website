<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\Api\Website\CrmLeadController;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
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
            $table->text('notes')->nullable();
            $table->unsignedBigInteger('assigned_team_member_id')->nullable();
            $table->string('created_by')->nullable();
            $table->string('updated_by')->nullable();
            $table->timestamps();
            $table->timestampTz('deleted_at')->nullable();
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
}

<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\Api\Website\ContactController;
use App\Repositories\Neon\ContactRepository;
use App\Services\Contacts\ContactWriteService;
use App\Services\Shared\CacheService;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class ContactWriteServiceTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();
        config(['cache.default' => 'array']);
        Cache::flush();

        foreach (['contact_name_parts', 'names', 'contact_timeline_events', 'contact_email_addresses', 'contact_phone_numbers', 'contacts', 'pfre_team_members'] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::create('pfre_team_members', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('full_name');
        });

        Schema::create('contacts', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('prefix')->nullable();
            $table->string('first_name');
            $table->string('middle_name')->nullable();
            $table->string('last_name')->nullable();
            $table->string('display_name');
            $table->string('nickname')->nullable();
            $table->string('company')->nullable();
            $table->string('primary_phone')->default('');
            $table->string('wa_phone')->nullable();
            $table->string('email')->nullable();
            $table->date('birthday')->nullable();
            $table->date('anniversary')->nullable();
            $table->string('contact_type')->nullable();
            $table->string('budget_range')->nullable();
            $table->string('address')->nullable();
            $table->string('city')->nullable();
            $table->text('notes')->nullable();
            $table->boolean('vip_starred')->default(false);
            $table->string('life_status')->default('unknown');
            $table->date('death_date')->nullable();
            $table->unsignedBigInteger('assigned_team_member_id')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->text('deletion_reason')->nullable();
            $table->timestamps();
        });

        Schema::create('names', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('name', 180);
            $table->timestamp('created_at')->nullable();
            $table->unique(['organization_id', 'name']);
        });

        Schema::create('contact_name_parts', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('contact_id');
            $table->unsignedBigInteger('name_id');
            $table->string('part_type', 16);
            $table->unsignedInteger('position');
            $table->timestamp('created_at')->nullable();
            $table->unique(['organization_id', 'contact_id', 'part_type', 'position']);
        });

        Schema::create('contact_phone_numbers', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->string('contact_id');
            $table->uuid('organization_id');
            $table->string('phone_number');
            $table->string('phone_e164')->nullable();
            $table->string('phone_type')->default('mobile');
            $table->boolean('is_primary')->default(false);
            $table->boolean('is_whatsapp')->default(false);
            $table->timestamp('verified_at')->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('contact_email_addresses', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->string('contact_id');
            $table->uuid('organization_id');
            $table->string('email_address');
            $table->string('email_type')->default('personal');
            $table->boolean('is_primary')->default(false);
            $table->timestamp('verified_at')->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('contact_timeline_events', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('contact_id');
            $table->string('event_type');
            $table->string('title');
            $table->text('description')->nullable();
            $table->timestamp('occurred_at');
            $table->string('source_type')->nullable();
            $table->string('source_id')->nullable();
            $table->string('visibility')->default('internal');
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at');
        });
    }

    protected function tearDown(): void
    {
        foreach (['contact_timeline_events', 'contact_email_addresses', 'contact_phone_numbers', 'contacts', 'pfre_team_members'] as $table) {
            Schema::dropIfExists($table);
        }
        parent::tearDown();
    }

    public function test_contact_create_update_and_archive_invalidate_only_the_current_tenant_cache_group(): void
    {
        $cache = new CacheService();
        $loaderCalls = 0;
        $loader = function () use (&$loaderCalls): int { return ++$loaderCalls; };

        $this->assertSame(1, $cache->rememberForTenant(self::ORG_A, 'contacts', 'index', 60, $loader));
        $this->assertSame(2, $cache->rememberForTenant(self::ORG_B, 'contacts', 'index', 60, $loader));

        $service = $this->service(self::ORG_A);
        $created = $service->create($this->tenant(self::ORG_A), ['first_name' => 'Cache Contact']);
        $this->assertSame(5, $cache->rememberForTenant(self::ORG_A, 'contacts', 'index', 60, $loader));
        $this->assertSame(2, $cache->rememberForTenant(self::ORG_B, 'contacts', 'index', 60, $loader));

        $service->update($this->tenant(self::ORG_A), $created['contact']['id'], ['first_name' => 'Updated Contact']);
        $this->assertSame(3, $cache->rememberForTenant(self::ORG_A, 'contacts', 'index', 60, $loader));

        $service->archive($this->tenant(self::ORG_A), $created['contact']['id'], 'Test archive');
        $this->assertSame(4, $cache->rememberForTenant(self::ORG_A, 'contacts', 'index', 60, $loader));
        $this->assertSame(2, $cache->rememberForTenant(self::ORG_B, 'contacts', 'index', 60, $loader));
    }

    public function test_create_writes_contact_channels_and_audit_without_exposing_identity_payloads(): void
    {
        $service = $this->service(self::ORG_A);
        $result = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Amit',
            'last_name' => 'Patil',
            'primary_phone' => '+919876543210',
            'wa_phone' => '+919876543211',
            'email' => 'amit@example.com',
            'contact_type' => 'Seller',
        ], '33333333-3333-4333-8333-333333333333');

        $this->assertTrue($result['created']);
        $this->assertSame('Amit Patil', $result['contact']['display_name']);
        $this->assertArrayNotHasKey('pan_number', $result['contact']);
        $this->assertArrayNotHasKey('raw_json', $result['contact']);
        $this->assertSame(2, DB::table('contact_phone_numbers')->where('contact_id', $result['contact']['id'])->count());
        $this->assertSame(1, DB::table('contact_phone_numbers')->where('contact_id', $result['contact']['id'])->where('is_primary', true)->count());
        $this->assertSame(1, DB::table('contact_phone_numbers')->where('contact_id', $result['contact']['id'])->where('is_whatsapp', true)->count());
        $this->assertSame('amit@example.com', DB::table('contact_email_addresses')->where('contact_id', $result['contact']['id'])->value('email_address'));
        $this->assertSame('contact_created', DB::table('contact_timeline_events')->where('contact_id', $result['contact']['id'])->value('event_type'));
    }

    public function test_duplicate_match_requires_explicit_confirmation_and_never_auto_merges(): void
    {
        $service = $this->service(self::ORG_A);
        $first = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Amit',
            'primary_phone' => '9876543210',
        ]);

        $duplicate = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Another Amit',
            'primary_phone' => '9876543210',
        ]);

        $this->assertFalse($duplicate['created']);
        $this->assertCount(1, $duplicate['duplicates']);
        $this->assertSame(1, DB::table('contacts')->where('organization_id', self::ORG_A)->count());

        $confirmed = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Another Amit',
            'primary_phone' => '9876543210',
        ], null, true);

        $this->assertTrue($confirmed['created']);
        $this->assertNotSame($first['contact']['id'], $confirmed['contact']['id']);
        $this->assertSame(2, DB::table('contacts')->where('organization_id', self::ORG_A)->count());
    }

    public function test_update_preserves_channel_history_and_deceased_status_is_not_soft_delete(): void
    {
        $service = $this->service(self::ORG_A);
        $created = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Meera',
            'primary_phone' => '9000000001',
            'wa_phone' => '9000000002',
            'email' => 'meera@example.com',
        ]);
        $id = $created['contact']['id'];

        $updated = $service->update($this->tenant(self::ORG_A), $id, [
            'first_name' => 'Meera',
            'primary_phone' => '9000000003',
            'wa_phone' => null,
            'email' => 'meera.new@example.com',
            'life_status' => 'deceased',
            'death_date' => '2026-12-01',
        ]);

        $this->assertSame('deceased', $updated['life_status']);
        $this->assertSame('Meera', $updated['display_name']);
        $this->assertNull($updated['deleted_at']);
        $this->assertSame(2, DB::table('contact_phone_numbers')->where('contact_id', $id)->where('is_primary', false)->count());
        $this->assertSame(0, DB::table('contact_phone_numbers')->where('contact_id', $id)->where('is_whatsapp', true)->count());
        $this->assertSame(1, DB::table('contact_email_addresses')->where('contact_id', $id)->where('is_primary', true)->count());
    }

    public function test_contact_update_and_archive_cannot_cross_organizations(): void
    {
        $service = $this->service(self::ORG_A);
        $created = $service->create($this->tenant(self::ORG_A), ['first_name' => 'Tenant A']);
        $id = $created['contact']['id'];

        $this->assertNull($service->update($this->tenant(self::ORG_B), $id, ['first_name' => 'Intruder']));
        $this->assertFalse($service->archive($this->tenant(self::ORG_B), $id, 'Not authorized'));
        $this->assertSame('Tenant A', DB::table('contacts')->where('id', $id)->value('first_name'));

        $this->assertTrue($service->archive($this->tenant(self::ORG_A), $id, 'Duplicate record'));
        $this->assertNotNull(DB::table('contacts')->where('id', $id)->value('deleted_at'));
    }

    public function test_team_assignment_must_belong_to_same_organization(): void
    {
        DB::table('pfre_team_members')->insert([
            'organization_id' => self::ORG_B,
            'full_name' => 'Other Tenant Agent',
        ]);

        $this->expectException(\Illuminate\Validation\ValidationException::class);
        $this->service(self::ORG_A)->create($this->tenant(self::ORG_A), [
            'first_name' => 'Contact',
            'assigned_team_member_id' => 1,
        ]);
    }

    private function service(string $organizationId): ContactWriteService
    {
        return new ContactWriteService(new ContactRepository($this->tenant($organizationId)), new CacheService());
    }

    private function tenant(string $organizationId): TenantContext
    {
        $request = Request::create('/');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationId]);
        return new TenantContext($request);
    }

    public function test_contact_api_requires_duplicate_confirmation_before_creating_a_match(): void
    {
        $payload = [
            'first_name' => 'API Contact',
            'primary_phone' => '9000000009',
        ];

        $request = Request::create('/api/website/v1/contacts', 'POST', $payload);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $tenant = $this->tenant(self::ORG_A);
        $controller = new ContactController();
        $created = $controller->store($request, $tenant, $this->service(self::ORG_A));
        $this->assertSame(201, $created->getStatusCode());

        $duplicateRequest = Request::create('/api/website/v1/contacts', 'POST', $payload);
        $duplicateRequest->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $duplicate = $controller->store($duplicateRequest, $tenant, $this->service(self::ORG_A));
        $this->assertSame(409, $duplicate->getStatusCode());
        $this->assertArrayHasKey('duplicate_candidates', $duplicate->getData(true)['errors']);

        $confirmedRequest = Request::create('/api/website/v1/contacts', 'POST', $payload + ['confirm_duplicate' => true]);
        $confirmedRequest->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $confirmed = $controller->store($confirmedRequest, $tenant, $this->service(self::ORG_A));
        $this->assertSame(201, $confirmed->getStatusCode());
        $this->assertSame(2, DB::table('contacts')->where('organization_id', self::ORG_A)->count());
    }



    public function test_duplicate_detection_checks_normalized_phone_and_email_channels(): void
    {
        $service = $this->service(self::ORG_A);
        $existing = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Normalized Only',
            'primary_phone' => '+919999000001',
            'email' => 'normalized@example.com',
        ]);

        DB::table('contacts')->where('id', $existing['contact']['id'])->update([
            'primary_phone' => '',
            'wa_phone' => null,
            'email' => null,
        ]);

        $duplicate = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Second Record',
            'primary_phone' => '+919999000001',
        ]);

        $this->assertFalse($duplicate['created']);
        $this->assertSame($existing['contact']['id'], $duplicate['duplicates'][0]['id']);

        $emailDuplicate = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Third Record',
            'email' => 'NORMALIZED@example.com',
        ]);

        $this->assertFalse($emailDuplicate['created']);
        $this->assertSame($existing['contact']['id'], $emailDuplicate['duplicates'][0]['id']);
    }



    public function test_contact_timeline_returns_only_internal_events_for_the_current_tenant(): void
    {
        $created = $this->service(self::ORG_A)->create($this->tenant(self::ORG_A), [
            'first_name' => 'Timeline Contact',
        ]);
        $contactId = $created['contact']['id'];

        DB::table('contact_timeline_events')->insert([
            'organization_id' => self::ORG_A,
            'contact_id' => $contactId,
            'event_type' => 'restricted_note',
            'title' => 'Restricted event',
            'visibility' => 'restricted',
            'occurred_at' => now()->addMinute(),
            'created_at' => now(),
        ]);
        DB::table('contact_timeline_events')->insert([
            'organization_id' => self::ORG_B,
            'contact_id' => $contactId,
            'event_type' => 'other_tenant_event',
            'title' => 'Other tenant event',
            'visibility' => 'internal',
            'occurred_at' => now()->addMinutes(2),
            'created_at' => now(),
        ]);

        $timeline = (new ContactRepository($this->tenant(self::ORG_A)))->timeline($contactId);

        $this->assertCount(1, $timeline);
        $this->assertSame('contact_created', $timeline->first()->event_type);
        $this->assertSame('Contact created', $timeline->first()->title);
        $this->assertCount(0, (new ContactRepository($this->tenant(self::ORG_B)))->timeline($contactId));
    }

    public function test_compound_first_middle_last_names_are_tokenized_and_shared_exactly_within_tenant(): void
    {
        $service = $this->service(self::ORG_A);
        $first = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Tasawwar Ali',
            'middle_name' => 'Ganesh Manindra',
            'last_name' => 'Roy Chowdhury',
        ]);

        $this->assertTrue($first['created']);
        $this->assertSame('Ganesh Manindra', $first['contact']['middle_name']);
        $this->assertSame(6, DB::table('names')->where('organization_id', self::ORG_A)->count());

        $parts = DB::table('contact_name_parts as p')
            ->join('names as n', function ($join): void {
                $join->on('n.id', '=', 'p.name_id')->on('n.organization_id', '=', 'p.organization_id');
            })
            ->where('p.organization_id', self::ORG_A)
            ->where('p.contact_id', $first['contact']['id'])
            ->orderBy('p.part_type')
            ->orderBy('p.position')
            ->get(['p.part_type', 'p.position', 'n.name'])
            ->map(static fn ($row): string => $row->part_type.':'.$row->position.':'.$row->name)
            ->all();

        $this->assertSame([
            'first:1:Tasawwar',
            'first:2:Ali',
            'last:1:Roy',
            'last:2:Chowdhury',
            'middle:1:Ganesh',
            'middle:2:Manindra',
        ], $parts);

        $second = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Tasawwar Kunal',
            'middle_name' => '',
            'last_name' => 'Roy Mehta',
        ]);
        $this->assertTrue($second['created']);
        $this->assertSame(8, DB::table('names')->where('organization_id', self::ORG_A)->count());
        $this->assertSame(4, DB::table('contact_name_parts')->where('contact_id', $second['contact']['id'])->count());
    }

    public function test_name_parts_update_reorders_tokens_without_losing_dictionary_history(): void
    {
        $service = $this->service(self::ORG_A);
        $created = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'A B',
            'middle_name' => 'C',
            'last_name' => 'D E',
        ]);
        $contactId = $created['contact']['id'];
        $beforeCount = DB::table('names')->where('organization_id', self::ORG_A)->count();

        $updated = $service->update($this->tenant(self::ORG_A), $contactId, [
            'first_name' => 'New First',
            'middle_name' => 'C D',
            'last_name' => 'Roy Chowdhury',
        ]);

        $this->assertSame('New First', $updated['first_name']);
        $this->assertSame('C D', $updated['middle_name']);
        $this->assertSame('Roy Chowdhury', $updated['last_name']);
        $this->assertSame('New First C D Roy Chowdhury', $updated['display_name']);
        $this->assertSame($beforeCount + 4, DB::table('names')->where('organization_id', self::ORG_A)->count());
        $this->assertSame(6, DB::table('contact_name_parts')->where('organization_id', self::ORG_A)->where('contact_id', $contactId)->count());
        $this->assertSame('C', DB::table('contact_name_parts as p')->join('names as n', 'n.id', '=', 'p.name_id')->where('p.contact_id', $contactId)->where('p.part_type', 'middle')->where('p.position', 1)->value('n.name'));
        $this->assertSame('D', DB::table('contact_name_parts as p')->join('names as n', 'n.id', '=', 'p.name_id')->where('p.contact_id', $contactId)->where('p.part_type', 'middle')->where('p.position', 2)->value('n.name'));
    }

    public function test_repeated_tokens_keep_distinct_positions_and_name_dictionary_is_tenant_scoped(): void
    {
        $serviceA = $this->service(self::ORG_A);
        $serviceB = $this->service(self::ORG_B);
        $a = $serviceA->create($this->tenant(self::ORG_A), [
            'first_name' => 'Saurav Saurav',
            'middle_name' => 'Ganesh',
            'last_name' => 'Chowdhury',
        ]);
        $b = $serviceB->create($this->tenant(self::ORG_B), [
            'first_name' => 'Saurav',
            'middle_name' => '',
            'last_name' => 'Chowdhury',
        ]);

        $this->assertSame(3, DB::table('names')->where('organization_id', self::ORG_A)->count());
        $this->assertSame(2, DB::table('names')->where('organization_id', self::ORG_B)->count());
        $this->assertSame(2, DB::table('contact_name_parts')->where('organization_id', self::ORG_A)->where('contact_id', $a['contact']['id'])->where('part_type', 'first')->count());
        $this->assertSame(2, DB::table('contact_name_parts')->where('organization_id', self::ORG_B)->where('contact_id', $b['contact']['id'])->count());
        $this->assertSame(1, DB::table('names')->where('organization_id', self::ORG_A)->where('name', 'Saurav')->count());
        $this->assertSame(1, DB::table('names')->where('organization_id', self::ORG_B)->where('name', 'Saurav')->count());
    }
    public function test_empty_middle_and_last_name_updates_clear_their_current_associations(): void
    {
        $service = $this->service(self::ORG_A);
        $created = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Amit',
            'middle_name' => 'Ganesh',
            'last_name' => 'Patil',
        ]);
        $contactId = $created['contact']['id'];

        $updated = $service->update($this->tenant(self::ORG_A), $contactId, [
            'middle_name' => null,
            'last_name' => null,
        ]);

        $this->assertNull($updated['middle_name']);
        $this->assertNull($updated['last_name']);
        $this->assertSame('Amit', $updated['display_name']);
        $this->assertSame(1, DB::table('contact_name_parts')->where('organization_id', self::ORG_A)->where('contact_id', $contactId)->count());
        $this->assertSame('Amit', DB::table('contact_name_parts as p')->join('names as n', 'n.id', '=', 'p.name_id')->where('p.contact_id', $contactId)->value('n.name'));
    }

}

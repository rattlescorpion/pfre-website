<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Middleware\ResolveWebsiteTenant;
use App\Http\Middleware\RequireWebsitePermission;
use App\Http\Controllers\DashboardController;
use App\Auth\WebsiteTenantPrincipal;
use Symfony\Component\HttpKernel\Exception\HttpException;
use App\Repositories\Neon\ContactRepository;
use App\Repositories\Neon\CrmLeadRepository;
use App\Repositories\Neon\PropertyRepository;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class ResolveWebsiteTenantTest extends TestCase
{
    private const SECRET = 'test-session-secret-at-least-32-characters-long';

    protected function setUp(): void
    {
        parent::setUp();
        putenv('SESSION_SECRET=' . self::SECRET);
        $_ENV['SESSION_SECRET'] = self::SECRET;
        $_SERVER['SESSION_SECRET'] = self::SECRET;
        config()->set('app.session_secret', self::SECRET);

        Schema::dropIfExists('platform_modules');
        Schema::dropIfExists('organization_modules');
        Schema::dropIfExists('role_permissions');
        Schema::dropIfExists('permissions');
        Schema::dropIfExists('membership_roles');
        Schema::dropIfExists('roles');
        Schema::dropIfExists('organization_memberships');
        Schema::dropIfExists('organizations');
        Schema::dropIfExists('app_users');
        Schema::dropIfExists('contacts');
        Schema::dropIfExists('pfre_crm_leads');
        Schema::dropIfExists('properties');
        Schema::dropIfExists('projects');

        Schema::create('pfre_crm_leads', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('name');
            $table->string('phone');
            $table->string('email')->nullable();
            $table->string('intent');
            $table->string('locality')->nullable();
            $table->string('budget')->nullable();
            $table->string('stage');
            $table->string('source');
            $table->date('follow_up_at')->nullable();
            $table->timestampTz('follow_up_at_time')->nullable();
            $table->text('notes')->nullable();
            $table->bigInteger('assigned_team_member_id')->nullable();
            $table->string('created_by')->nullable();
            $table->string('updated_by')->nullable();
            $table->timestamps();
            $table->timestamp('deleted_at')->nullable();
            $table->json('legacy_payload')->nullable();
        });
        Schema::create('properties', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('title');
            $table->string('intent');
            $table->string('locality');
            $table->string('price_display');
            $table->string('project_id')->nullable();
            $table->string('district')->nullable();
            $table->string('taluka')->nullable();
            $table->string('village')->nullable();
            $table->boolean('is_deleted')->default(false);
            $table->timestamps();
        });

        Schema::create('projects', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('name');
            $table->string('district')->nullable();
            $table->string('taluka')->nullable();
            $table->string('village')->nullable();
            $table->string('locality')->nullable();
            $table->string('area_name')->nullable();
            $table->string('city')->nullable();
            $table->string('state')->nullable();
            $table->string('country')->nullable();
            $table->string('postal_code')->nullable();
            $table->string('full_address')->nullable();
            $table->timestamps();
        });

        Schema::create('contacts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('prefix')->nullable();
            $table->string('first_name')->nullable();
            $table->string('last_name')->nullable();
            $table->string('display_name')->nullable();
            $table->string('nickname')->nullable();
            $table->string('company')->nullable();
            $table->string('primary_phone')->nullable();
            $table->string('wa_phone')->nullable();
            $table->string('email')->nullable();
            $table->date('birthday')->nullable();
            $table->date('anniversary')->nullable();
            $table->string('contact_type')->nullable();
            $table->string('budget_range')->nullable();
            $table->text('address')->nullable();
            $table->string('city')->nullable();
            $table->text('notes')->nullable();
            $table->boolean('vip_starred')->default(false);
            $table->string('life_status')->nullable();
            $table->date('death_date')->nullable();
            $table->timestamps();
            $table->uuid('assigned_team_member_id')->nullable();
        });

        Schema::create('app_users', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('email')->unique();
            $table->string('full_name');
            $table->string('status')->default('active');
        });
        Schema::create('organizations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->string('slug');
            $table->string('status')->default('active');
        });
        Schema::create('organization_memberships', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->uuid('user_id');
            $table->string('status')->default('active');
            $table->timestamp('created_at')->nullable();
        });
        Schema::create('roles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('role_key');
        });
        Schema::create('membership_roles', function (Blueprint $table) {
            $table->uuid('organization_id');
            $table->uuid('membership_id');
            $table->uuid('role_id');
        });
        Schema::create('permissions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('permission_key');
            $table->string('module_key')->nullable();
        });
        Schema::create('role_permissions', function (Blueprint $table) {
            $table->uuid('role_id');
            $table->uuid('permission_id');
        });
        Schema::create('organization_modules', function (Blueprint $table) {
            $table->uuid('organization_id');
            $table->uuid('module_id');
            $table->boolean('is_enabled')->default(true);
        });
        Schema::create('platform_modules', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('module_key');
            $table->boolean('is_active')->default(true);
        });
    }

    public function test_missing_cookie_is_rejected(): void
    {
        $request = Request::create('/api/v1/test', 'GET');
        $response = (new ResolveWebsiteTenant())->handle($request, fn () => response()->json(['ok' => true]));

        $this->assertSame(401, $response->getStatusCode());
    }

    public function test_expired_or_tampered_cookie_is_rejected(): void
    {
        $request = Request::create('/api/v1/test', 'GET');
        $request->cookies->set(ResolveWebsiteTenant::COOKIE_NAME, $this->signedCookie([
            'email' => 'owner@example.com',
            'role' => 'owner',
            'exp' => time() - 60,
        ]));
        $response = (new ResolveWebsiteTenant())->handle($request, fn () => response()->json(['ok' => true]));
        $this->assertSame(401, $response->getStatusCode());

        $validCookie = $this->signedCookie([
            'email' => 'owner@example.com',
            'role' => 'owner',
            'exp' => time() + 300,
        ]);
        $request->cookies->set(ResolveWebsiteTenant::COOKIE_NAME, $validCookie . 'tampered');
        $tamperedResponse = (new ResolveWebsiteTenant())->handle($request, fn () => response()->json(['ok' => true]));
        $this->assertSame(401, $tamperedResponse->getStatusCode());
    }

    public function test_active_membership_resolves_canonical_tenant_context(): void
    {
        $userId = '11111111-1111-4111-8111-111111111111';
        $orgId = '22222222-2222-4222-8222-222222222222';
        $membershipId = '33333333-3333-4333-8333-333333333333';
        DB::table('app_users')->insert([
            'id' => $userId, 'email' => 'owner@example.com', 'full_name' => 'PFRE Owner', 'status' => 'active',
        ]);
        DB::table('organizations')->insert([
            'id' => $orgId, 'name' => 'PFRE', 'slug' => 'pfre', 'status' => 'active',
        ]);
        DB::table('organization_memberships')->insert([
            'id' => $membershipId, 'organization_id' => $orgId, 'user_id' => $userId,
            'status' => 'active', 'created_at' => now(),
        ]);
        $roleId = '66666666-6666-4666-8666-666666666666';
        $moduleId = '77777777-7777-4777-8777-777777777777';
        $permissionId = '88888888-8888-4888-8888-888888888888';
        DB::table('roles')->insert(['id' => $roleId, 'organization_id' => $orgId, 'role_key' => 'owner']);
        DB::table('membership_roles')->insert([
            'organization_id' => $orgId, 'membership_id' => $membershipId, 'role_id' => $roleId,
        ]);
        DB::table('platform_modules')->insert([
            'id' => $moduleId, 'module_key' => 'e-registrations', 'is_active' => true,
        ]);
        DB::table('organization_modules')->insert([
            'organization_id' => $orgId, 'module_id' => $moduleId, 'is_enabled' => true,
        ]);
        DB::table('permissions')->insert([
            'id' => $permissionId, 'permission_key' => 'e-registrations.view', 'module_key' => 'e-registrations',
        ]);
        DB::table('role_permissions')->insert(['role_id' => $roleId, 'permission_id' => $permissionId]);

        $request = Request::create('/api/v1/test', 'GET');
        $request->cookies->set(ResolveWebsiteTenant::COOKIE_NAME, $this->signedCookie([
            'email' => 'OWNER@example.com', 'role' => 'owner', 'exp' => time() + 300,
        ]));
        $response = (new ResolveWebsiteTenant())->handle(
            $request,
            fn ($nextRequest) => response()->json([
                'context' => $nextRequest->attributes->get('website_tenant'),
                'authenticated_user_id' => $nextRequest->user()?->getAuthIdentifier(),
                'has_registration_view' => $nextRequest->user()?->hasPermission('e-registrations.view'),
                'has_disabled_permission' => $nextRequest->user()?->hasPermission('e-registrations.approve'),
            ])
        );

        $this->assertSame(200, $response->getStatusCode());
        $result = json_decode((string) $response->getContent(), true);
        $context = $result['context'];
        $this->assertSame($userId, $context['user_id']);
        $this->assertSame($orgId, $context['organization_id']);
        $this->assertSame($membershipId, $context['membership_id']);
        $this->assertSame($userId, $result['authenticated_user_id']);
        $this->assertTrue($result['has_registration_view']);
        $this->assertFalse($result['has_disabled_permission']);
    }

    public function test_multiple_active_memberships_require_explicit_organization_selection(): void
    {
        $userId = '11111111-1111-4111-8111-111111111111';
        DB::table('app_users')->insert([
            'id' => $userId, 'email' => 'owner@example.com', 'full_name' => 'PFRE Owner', 'status' => 'active',
        ]);
        foreach ([
            ['id' => '22222222-2222-4222-8222-222222222222', 'membership' => '44444444-4444-4444-8444-444444444444', 'slug' => 'org-a'],
            ['id' => '33333333-3333-4333-8333-333333333333', 'membership' => '55555555-5555-4555-8555-555555555555', 'slug' => 'org-b'],
        ] as $row) {
            DB::table('organizations')->insert([
                'id' => $row['id'], 'name' => $row['slug'], 'slug' => $row['slug'], 'status' => 'active',
            ]);
            DB::table('organization_memberships')->insert([
                'id' => $row['membership'], 'organization_id' => $row['id'], 'user_id' => $userId,
                'status' => 'active', 'created_at' => now(),
            ]);
        }

        $request = Request::create('/api/v1/test', 'GET');
        $request->cookies->set(ResolveWebsiteTenant::COOKIE_NAME, $this->signedCookie([
            'email' => 'owner@example.com', 'role' => 'owner', 'exp' => time() + 300,
        ]));
        $response = (new ResolveWebsiteTenant())->handle($request, fn () => response()->json(['ok' => true]));

        $this->assertSame(409, $response->getStatusCode());
        $this->assertStringContainsString('ORGANIZATION_SELECTION_REQUIRED', (string) $response->getContent());
    }

    public function test_contact_repository_cannot_read_another_organizations_contacts(): void
    {
        $organizationA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        $organizationB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        $contactA = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        $contactB = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

        DB::table('contacts')->insert([
            [
                'id' => $contactA,
                'organization_id' => $organizationA,
                'display_name' => 'Organization A contact',
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => $contactB,
                'organization_id' => $organizationB,
                'display_name' => 'Organization B private contact',
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);

        $request = Request::create('/api/website/v1/contacts', 'GET');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationA]);
        $tenant = new TenantContext($request);
        $repository = new ContactRepository($tenant);

        $this->assertSame([$contactA], $repository->list()->pluck('id')->all());
        $this->assertNotNull($repository->find($contactA));
        $this->assertNull($repository->find($contactB));
    }


    public function test_lead_repository_cannot_list_or_fetch_another_organizations_leads(): void
    {
        $organizationA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        $organizationB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        $leadA = 'lead-org-a';
        $leadB = 'lead-org-b';

        DB::table('pfre_crm_leads')->insert([
            [
                'id' => $leadA, 'organization_id' => $organizationA, 'name' => 'A lead',
                'phone' => '9000000001', 'intent' => 'buy', 'stage' => 'new',
                'source' => 'manual', 'created_at' => now(), 'updated_at' => now(),
                'legacy_payload' => '{}',
            ],
            [
                'id' => $leadB, 'organization_id' => $organizationB, 'name' => 'B private lead',
                'phone' => '9000000002', 'intent' => 'buy', 'stage' => 'new',
                'source' => 'manual', 'created_at' => now(), 'updated_at' => now(),
                'legacy_payload' => '{}',
            ],
        ]);

        $request = Request::create('/api/website/v1/crm/leads', 'GET');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationA]);
        $repository = new CrmLeadRepository(new TenantContext($request));

        $this->assertSame([$leadA], $repository->list()->pluck('id')->all());
        $this->assertNotNull($repository->find($leadA));
        $this->assertNull($repository->find($leadB));
    }

    public function test_property_repository_cannot_list_or_fetch_another_organizations_properties(): void
    {
        $organizationA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        $organizationB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        $propertyA = 'property-org-a';
        $propertyB = 'property-org-b';

        DB::table('properties')->insert([
            [
                'id' => $propertyA, 'organization_id' => $organizationA, 'title' => 'A property',
                'intent' => 'sale', 'locality' => 'Malad', 'price_display' => '₹1 Cr',
                'is_deleted' => false, 'created_at' => now(), 'updated_at' => now(),
            ],
            [
                'id' => $propertyB, 'organization_id' => $organizationB, 'title' => 'B private property',
                'intent' => 'sale', 'locality' => 'Andheri', 'price_display' => '₹2 Cr',
                'is_deleted' => false, 'created_at' => now(), 'updated_at' => now(),
            ],
        ]);

        $request = Request::create('/api/website/v1/properties', 'GET');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationA]);
        $repository = new PropertyRepository(new TenantContext($request));

        $this->assertSame([$propertyA], $repository->list()->pluck('id')->all());
        $this->assertNotNull($repository->find($propertyA));
        $this->assertNull($repository->find($propertyB));
    }


    public function test_dashboard_kpis_are_limited_to_the_active_organization(): void
    {
        $organizationA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        $organizationB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

        foreach ([
            ['id' => 'lead-a', 'organization_id' => $organizationA, 'name' => 'A lead', 'stage' => 'new'],
            ['id' => 'lead-b', 'organization_id' => $organizationB, 'name' => 'B lead', 'stage' => 'new'],
        ] as $lead) {
            DB::table('pfre_crm_leads')->insert($lead + [
                'phone' => '9000000000', 'intent' => 'buy', 'source' => 'manual',
                'created_at' => now(), 'updated_at' => now(), 'legacy_payload' => '{}',
            ]);
        }

        foreach ([
            ['id' => 'property-a', 'organization_id' => $organizationA, 'title' => 'A property'],
            ['id' => 'property-b', 'organization_id' => $organizationB, 'title' => 'B property'],
        ] as $property) {
            DB::table('properties')->insert($property + [
                'intent' => 'buy', 'locality' => 'Malad', 'price_display' => '₹1 Cr',
                'is_deleted' => false, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        foreach ([
            ['id' => 'project-a', 'organization_id' => $organizationA, 'name' => 'A project'],
            ['id' => 'project-b', 'organization_id' => $organizationB, 'name' => 'B project'],
        ] as $project) {
            DB::table('projects')->insert($project + ['created_at' => now(), 'updated_at' => now()]);
        }

        foreach ([
            ['id' => 'contact-a', 'organization_id' => $organizationA, 'display_name' => 'A contact'],
            ['id' => 'contact-b', 'organization_id' => $organizationB, 'display_name' => 'B contact'],
        ] as $contact) {
            DB::table('contacts')->insert($contact + [
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        $request = Request::create('/dashboard', 'GET');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationA]);
        $view = (new DashboardController())->index($request, new TenantContext($request));
        $kpis = $view->getData()['kpis'];

        $this->assertSame(1, $kpis['active_leads']);
        $this->assertSame(1, $kpis['active_properties']);
        $this->assertSame(1, $kpis['active_projects']);
        $this->assertSame(1, $kpis['contacts']);
    }


    public function test_web_permission_middleware_allows_a_granted_permission(): void
    {
        $request = Request::create('/dashboard', 'GET');
        $request->setUserResolver(static fn () => new WebsiteTenantPrincipal(
            ['id' => '11111111-1111-4111-8111-111111111111', 'email' => 'owner@example.com'],
            ['owner'],
            ['dashboard.view']
        ));

        $response = (new RequireWebsitePermission())->handle(
            $request,
            fn () => response('allowed', 200),
            'dashboard.view'
        );

        $this->assertSame(200, $response->getStatusCode());
        $this->assertSame('allowed', $response->getContent());
    }

    public function test_web_permission_middleware_denies_a_missing_permission(): void
    {
        $request = Request::create('/dashboard', 'GET');
        $request->setUserResolver(static fn () => new WebsiteTenantPrincipal(
            ['id' => '11111111-1111-4111-8111-111111111111', 'email' => 'owner@example.com'],
            ['owner'],
            ['crm.view']
        ));

        $this->expectException(HttpException::class);
        (new RequireWebsitePermission())->handle($request, fn () => response('unexpected', 200), 'dashboard.view');
    }

    public function test_crm_lead_http_routes_enforce_tenant_isolation_for_create_update_and_delete(): void
    {
        $userId = '11111111-1111-4111-8111-111111111111';
        $organizationA = '22222222-2222-4222-8222-222222222222';
        $organizationB = '99999999-9999-4999-8999-999999999999';
        $membershipId = '33333333-3333-4333-8333-333333333333';
        $roleId = '66666666-6666-4666-8666-666666666666';

        DB::table('app_users')->insert([
            'id' => $userId, 'email' => 'owner@example.com', 'full_name' => 'PFRE Owner', 'status' => 'active',
        ]);
        foreach ([
            ['id' => $organizationA, 'name' => 'Tenant A', 'slug' => 'tenant-a'],
            ['id' => $organizationB, 'name' => 'Tenant B', 'slug' => 'tenant-b'],
        ] as $organization) {
            DB::table('organizations')->insert($organization + ['status' => 'active']);
        }
        DB::table('organization_memberships')->insert([
            'id' => $membershipId, 'organization_id' => $organizationA, 'user_id' => $userId,
            'status' => 'active', 'created_at' => now(),
        ]);
        DB::table('roles')->insert([
            'id' => $roleId, 'organization_id' => $organizationA, 'role_key' => 'owner',
        ]);
        DB::table('membership_roles')->insert([
            'organization_id' => $organizationA, 'membership_id' => $membershipId, 'role_id' => $roleId,
        ]);

        foreach (['crm.view', 'crm.create', 'crm.update', 'crm.delete'] as $index => $permissionKey) {
            $permissionId = sprintf('88888888-8888-4888-8888-%012d', $index + 1);
            DB::table('permissions')->insert([
                'id' => $permissionId, 'permission_key' => $permissionKey, 'module_key' => null,
            ]);
            DB::table('role_permissions')->insert([
                'role_id' => $roleId, 'permission_id' => $permissionId,
            ]);
        }

        Schema::dropIfExists('website_audit_events');
        Schema::create('website_audit_events', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->uuid('user_id');
            $table->uuid('membership_id');
            $table->string('action_key', 160);
            $table->string('entity_type', 100);
            $table->string('entity_id')->nullable();
            $table->string('http_method', 10);
            $table->text('request_path');
            $table->string('request_id', 255)->nullable();
            $table->unsignedSmallInteger('status_code');
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->json('metadata');
            $table->timestamp('created_at')->useCurrent();
        });

        Schema::dropIfExists('pfre_crm_lead_activity');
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

        DB::table('pfre_crm_leads')->insert([
            'id' => 'tenant-b-private-lead',
            'organization_id' => $organizationB,
            'name' => 'Tenant B private lead',
            'phone' => '9000000002',
            'intent' => 'buy',
            'stage' => 'new',
            'source' => 'manual',
            'created_at' => now(),
            'updated_at' => now(),
            'legacy_payload' => '{}',
        ]);

        $cookie = $this->signedCookie([
            'email' => 'owner@example.com',
            'role' => 'owner',
            'exp' => time() + 300,
        ]);

        $created = $this->sessionJsonRequest('POST', '/api/website/v1/crm/leads', $cookie, [
            'name' => 'Tenant A buyer',
            'phone' => '+919876543210',
            'intent' => 'buy',
            'stage' => 'new',
        ]);
        $created->assertCreated()->assertJsonPath('data.name', 'Tenant A buyer');
        $tenantALeadId = $created->json('data.id');
        $this->assertSame($organizationA, DB::table('pfre_crm_leads')->where('id', $tenantALeadId)->value('organization_id'));

        $this->sessionJsonRequest('PATCH', '/api/website/v1/crm/leads/tenant-b-private-lead', $cookie, ['stage' => 'closed'])
            ->assertNotFound();

        $this->sessionJsonRequest('DELETE', '/api/website/v1/crm/leads/tenant-b-private-lead', $cookie)
            ->assertNotFound();

        $tenantBLead = DB::table('pfre_crm_leads')->where('id', 'tenant-b-private-lead')->first();
        $this->assertSame('new', $tenantBLead->stage);
        $this->assertNull($tenantBLead->deleted_at);
        $this->assertSame(0, DB::table('pfre_crm_lead_activity')->where('lead_id', 'tenant-b-private-lead')->count());

        DB::table('role_permissions')
            ->where('role_id', $roleId)
            ->whereIn('permission_id', DB::table('permissions')->where('permission_key', 'crm.update')->select('id'))
            ->delete();

        $this->sessionJsonRequest('PATCH', '/api/website/v1/crm/leads/'.$tenantALeadId, $cookie, ['stage' => 'closed'])
            ->assertForbidden();
        $this->assertSame('new', DB::table('pfre_crm_leads')->where('id', $tenantALeadId)->value('stage'));

        DB::table('role_permissions')->insert([
            'role_id' => $roleId,
            'permission_id' => DB::table('permissions')->where('permission_key', 'crm.update')->value('id'),
        ]);

        $this->sessionJsonRequest('PATCH', '/api/website/v1/crm/leads/'.$tenantALeadId, $cookie, ['stage' => 'contacted'])
            ->assertOk()
            ->assertJsonPath('data.stage', 'contacted');

        $this->sessionJsonRequest('DELETE', '/api/website/v1/crm/leads/'.$tenantALeadId, $cookie)
            ->assertOk()
            ->assertJsonPath('data.deleted', true);
    }


    private function sessionJsonRequest(string $method, string $uri, string $cookie, array $payload = [])
    {
        return $this->call(
            $method,
            $uri,
            [],
            [ResolveWebsiteTenant::COOKIE_NAME => $cookie],
            [],
            ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json'],
            json_encode($payload, JSON_THROW_ON_ERROR)
        );
    }

    private function signedCookie(array $payload): string
    {
        $encoded = rtrim(strtr(base64_encode(json_encode($payload, JSON_THROW_ON_ERROR)), '+/', '-_'), '=');
        $signature = rtrim(strtr(base64_encode(hash_hmac('sha256', $encoded, self::SECRET, true)), '+/', '-_'), '=');
        return $encoded . '.' . $signature;
    }
}

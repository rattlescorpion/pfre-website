<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\ProjectController;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class ProjectWorkspaceTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();
        Schema::dropIfExists('projects');
        Schema::create('projects', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('name');
            $table->string('project_type');
            $table->text('property_types')->default('{}');
            $table->string('developer_name')->nullable();
            $table->string('project_status')->default('unknown');
            $table->string('project_rera_id')->nullable();
            $table->boolean('society_formed')->default(false);
            $table->string('society_name')->nullable();
            $table->string('default_building_name')->nullable();
            $table->string('road')->nullable();
            $table->string('locality')->nullable();
            $table->string('area_name')->nullable();
            $table->string('city')->default('Mumbai');
            $table->string('district')->nullable();
            $table->string('state')->default('Maharashtra');
            $table->string('country')->default('India');
            $table->string('police_station')->nullable();
            $table->string('post_office')->nullable();
            $table->string('postal_code')->nullable();
            $table->string('landmark')->nullable();
            $table->string('full_address')->nullable();
            $table->decimal('land_area', 14, 2)->nullable();
            $table->string('land_area_unit')->nullable();
            $table->text('description')->nullable();
            $table->text('notes')->nullable();
            $table->string('taluka')->nullable();
            $table->string('village')->nullable();
            $table->timestamps();
        });

        Schema::dropIfExists('companies');
        Schema::create('companies', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('legal_name');
            $table->string('trade_name')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->timestamps();
        });
        Schema::dropIfExists('project_company_links');
        Schema::create('project_company_links', function (Blueprint $table): void {
            $table->id();
            $table->uuid('organization_id');
            $table->string('project_id');
            $table->uuid('company_id');
            $table->string('relationship_type');
            $table->boolean('is_primary_promoter')->default(false);
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable();
            $table->string('verification_status')->default('unverified');
            $table->string('source_reference')->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->timestamps();
        });

        Schema::dropIfExists('properties');
        Schema::create('properties', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('project_id');
            $table->boolean('is_deleted')->default(false);
        });
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('project_company_links');
        Schema::dropIfExists('companies');
        Schema::dropIfExists('properties');
        Schema::dropIfExists('projects');
        parent::tearDown();
    }

    public function test_project_inventory_uses_stable_tenant_scoped_pagination(): void
    {
        $now = now();
        $rows = [];
        for ($i = 1; $i <= 31; $i++) {
            $rows[] = [
                'id' => 'project-page-'.$i,
                'organization_id' => self::ORG_A,
                'name' => 'Project '.$i,
                'project_type' => 'residential',
                'property_types' => '{}',
                'project_status' => 'ready',
                'developer_name' => 'PFRE Test Developer',
                'project_rera_id' => null,
                'locality' => 'Malad West',
                'district' => 'Mumbai Suburban',
                'created_at' => $now,
                'updated_at' => $now->copy()->addSeconds($i),
            ];
        }
        DB::table('projects')->insert($rows);
        DB::table('projects')->insert([
            'id' => 'foreign-project',
            'organization_id' => self::ORG_B,
            'name' => 'Foreign tenant project',
            'project_type' => 'residential',
            'property_types' => '{}',
            'project_status' => 'ready',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $request = Request::create('/inventory/projects?search=PFRE&status=ready');
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $view = app(ProjectController::class)->index($request, new TenantContext($request));
        $page = $view->getData()['projects'];

        $this->assertSame(31, $page->total());
        $this->assertCount(25, $page->items());
        $this->assertSame(1, $page->currentPage());
        $this->assertSame('Project 31', $page->items()[0]->name);
    }

    public function test_project_creation_is_scoped_to_the_active_organization(): void
    {
        $request = Request::create('/inventory/projects', 'POST', [
            'name' => 'ORCA HEIGHTS',
            'project_type' => 'residential',
            'project_status' => 'under_construction',
            'district' => 'Mumbai Suburban',
            'taluka' => 'Borivali',
            'village' => 'Malad',
            'locality' => 'Malad West',
            'property_types' => ['apartment'],
            'property_types_present' => '1',
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(ProjectController::class)->store($request, new TenantContext($request));

        $this->assertSame(302, $response->getStatusCode());
        $project = DB::table('projects')->first();
        $this->assertSame(self::ORG_A, $project->organization_id);
        $this->assertSame('ORCA HEIGHTS', $project->name);
        $this->assertSame('Malad West', $project->locality);
        $this->assertSame('under_construction', $project->project_status);
    }

    public function test_project_archive_is_soft_and_does_not_delete_the_record(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-a', 'organization_id' => self::ORG_A,
            'name' => 'Project A', 'project_type' => 'residential',
            'property_types' => '{}', 'project_status' => 'ready',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $request = Request::create('/inventory/projects/project-a', 'DELETE');
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(ProjectController::class)->archive('project-a', new TenantContext($request));

        $this->assertSame(302, $response->getStatusCode());
        $this->assertSame(1, DB::table('projects')->count());
        $this->assertSame('archived', DB::table('projects')->where('id', 'project-a')->value('project_status'));
    }

    public function test_project_archive_is_blocked_while_active_properties_are_linked(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-with-property', 'organization_id' => self::ORG_A,
            'name' => 'Active Project', 'project_type' => 'residential',
            'property_types' => '{}', 'project_status' => 'ready',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('properties')->insert([
            'id' => 'active-property', 'organization_id' => self::ORG_A,
            'project_id' => 'project-with-property', 'is_deleted' => false,
        ]);
        $request = Request::create('/inventory/projects/project-with-property', 'DELETE');
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(ProjectController::class)->archive('project-with-property', new TenantContext($request));

        $this->assertSame(302, $response->getStatusCode());
        $this->assertSame('ready', DB::table('projects')->where('id', 'project-with-property')->value('project_status'));
        $this->assertSame(1, DB::table('properties')->where('id', 'active-property')->where('is_deleted', false)->count());
    }

    public function test_project_archive_is_allowed_when_only_deleted_properties_remain(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-with-deleted-property', 'organization_id' => self::ORG_A,
            'name' => 'Archived Property Project', 'project_type' => 'residential',
            'property_types' => '{}', 'project_status' => 'ready',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('properties')->insert([
            'id' => 'deleted-property', 'organization_id' => self::ORG_A,
            'project_id' => 'project-with-deleted-property', 'is_deleted' => true,
        ]);
        $request = Request::create('/inventory/projects/project-with-deleted-property', 'DELETE');
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(ProjectController::class)->archive('project-with-deleted-property', new TenantContext($request));

        $this->assertSame(302, $response->getStatusCode());
        $this->assertSame('archived', DB::table('projects')->where('id', 'project-with-deleted-property')->value('project_status'));
        $this->assertSame(1, DB::table('properties')->where('id', 'deleted-property')->count());
    }

    public function test_project_company_link_uses_existing_company_and_is_tenant_scoped(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-company-a', 'organization_id' => self::ORG_A,
            'name' => 'Company Project', 'project_type' => 'residential',
            'property_types' => '{}', 'project_status' => 'ready',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        DB::table('companies')->insert([
            'id' => $companyId, 'organization_id' => self::ORG_A,
            'legal_name' => 'PFRE Test Developer', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $request = Request::create('/inventory/projects/project-company-a/companies', 'POST', [
            'company_id' => $companyId,
            'relationship_type' => 'developer',
            'is_primary_promoter' => '1',
            'verification_status' => 'document_verified',
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(ProjectController::class)->storeCompanyLink($request, 'project-company-a', new TenantContext($request));

        $this->assertSame(302, $response->getStatusCode());
        $this->assertSame(1, DB::table('project_company_links')->where('organization_id', self::ORG_A)->count());
        $this->assertSame($companyId, DB::table('project_company_links')->value('company_id'));
        $this->assertTrue((bool) DB::table('project_company_links')->value('is_primary_promoter'));
    }

    public function test_project_company_link_rejects_a_company_from_another_organization(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-company-tenant', 'organization_id' => self::ORG_A,
            'name' => 'Tenant Project', 'project_type' => 'residential',
            'property_types' => '{}', 'project_status' => 'ready',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $companyId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        DB::table('companies')->insert([
            'id' => $companyId, 'organization_id' => self::ORG_B,
            'legal_name' => 'Foreign Company', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $request = Request::create('/inventory/projects/project-company-tenant/companies', 'POST', [
            'company_id' => $companyId,
            'relationship_type' => 'developer',
            'verification_status' => 'unverified',
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(ProjectController::class)->storeCompanyLink($request, 'project-company-tenant', new TenantContext($request));

        $this->assertSame(302, $response->getStatusCode());
        $this->assertSame(0, DB::table('project_company_links')->count());
    }

    public function test_project_company_relationship_archive_retains_the_link_record(): void
    {
        $linkId = DB::table('project_company_links')->insertGetId([
            'organization_id' => self::ORG_A, 'project_id' => 'project-company-archive',
            'company_id' => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            'relationship_type' => 'developer', 'is_primary_promoter' => true,
            'verification_status' => 'unverified', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $request = Request::create('/inventory/projects/project-company-archive/companies/'.$linkId, 'DELETE');
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(ProjectController::class)->archiveCompanyLink($request, 'project-company-archive', $linkId, new TenantContext($request));

        $this->assertSame(302, $response->getStatusCode());
        $this->assertSame(1, DB::table('project_company_links')->where('id', $linkId)->count());
        $this->assertNotNull(DB::table('project_company_links')->where('id', $linkId)->value('deleted_at'));
    }

    public function test_project_archive_cannot_change_another_organizations_record(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-b', 'organization_id' => self::ORG_B,
            'name' => 'Other Tenant Project', 'project_type' => 'residential',
            'property_types' => '{}', 'project_status' => 'ready',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $request = Request::create('/inventory/projects/project-b', 'DELETE');
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        try {
            app(ProjectController::class)->archive('project-b', new TenantContext($request));
            $this->fail('Expected cross-tenant project archive to return 404.');
        } catch (\Symfony\Component\HttpKernel\Exception\HttpException $exception) {
            $this->assertSame(404, $exception->getStatusCode());
        }
        $this->assertSame('ready', DB::table('projects')->where('id', 'project-b')->value('project_status'));
    }
}

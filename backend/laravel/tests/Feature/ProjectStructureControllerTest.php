<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\Api\Website\ProjectStructureController;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class ProjectStructureControllerTest extends TestCase
{
    private const ORG_A = '00000000-0000-4000-8000-000000000001';
    private const ORG_B = '00000000-0000-4000-8000-000000000004';
    private const PROJECT_A = 'project-org-a';

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('project_floors');
        Schema::dropIfExists('project_buildings');
        Schema::dropIfExists('projects');

        Schema::create('projects', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->string('organization_id');
        });

        Schema::create('project_buildings', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->string('project_id');
            $table->string('organization_id');
            $table->string('building_name');
            $table->unsignedBigInteger('parent_building_id')->nullable();
            $table->string('building_code')->nullable();
            $table->string('building_type');
            $table->string('construction_status');
            $table->integer('total_floor_count')->nullable();
            $table->boolean('ground_floor_included');
            $table->integer('basement_levels')->nullable();
            $table->integer('podium_levels')->nullable();
            $table->date('possession_date')->nullable();
            $table->string('possession_text')->nullable();
            $table->string('rera_registration_no')->nullable();
            $table->text('notes')->nullable();
            $table->string('verification_status');
            $table->timestamp('created_at')->nullable();
            $table->timestamp('updated_at')->nullable();
            $table->timestampTz('archived_at')->nullable();
            $table->uuid('archived_by_user_id')->nullable();
            $table->text('archive_reason')->nullable();
        });

        Schema::create('project_floors', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->unsignedBigInteger('building_id');
            $table->string('organization_id');
            $table->integer('floor_number')->nullable();
            $table->string('floor_label');
            $table->string('floor_type');
            $table->boolean('is_habitable');
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->timestampTz('archived_at')->nullable();
            $table->uuid('archived_by_user_id')->nullable();
            $table->text('archive_reason')->nullable();
        });

        DB::table('projects')->insert([
            ['id' => self::PROJECT_A, 'organization_id' => self::ORG_A],
            ['id' => 'project-org-b', 'organization_id' => self::ORG_B],
        ]);
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('project_floors');
        Schema::dropIfExists('project_buildings');
        Schema::dropIfExists('projects');
        parent::tearDown();
    }

    public function test_building_and_floor_creation_use_the_authenticated_tenant_scope(): void
    {
        $controller = app(ProjectStructureController::class);

        $buildingRequest = Request::create('/api/website/v1/projects/'.self::PROJECT_A.'/buildings', 'POST', [
            'building_name' => 'Tower A',
        ]);
        $buildingRequest->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $building = $controller->storeBuilding(
            $buildingRequest,
            self::PROJECT_A,
            new TenantContext($buildingRequest)
        );

        $this->assertSame(201, $building->getStatusCode());
        $buildingData = $building->getData(true)['data'];
        $this->assertSame(self::ORG_A, $buildingData['organization_id']);
        $this->assertSame(self::PROJECT_A, $buildingData['project_id']);

        $floorRequest = Request::create('/api/website/v1/buildings/'.$buildingData['id'].'/floors', 'POST', [
            'floor_label' => 'Ground Floor',
        ]);
        $floorRequest->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $floor = $controller->storeFloor(
            $floorRequest,
            (int) $buildingData['id'],
            new TenantContext($floorRequest)
        );

        $this->assertSame(201, $floor->getStatusCode());
        $floorData = $floor->getData(true)['data'];
        $this->assertSame(self::ORG_A, $floorData['organization_id']);
        $this->assertSame((int) $buildingData['id'], (int) $floorData['building_id']);
        $this->assertSame('Ground Floor', $floorData['floor_label']);
    }

    public function test_wing_creation_requires_and_persists_a_parent_building(): void
    {
        $controller = app(ProjectStructureController::class);
        $parentRequest = Request::create('/api/website/v1/projects/'.self::PROJECT_A.'/buildings', 'POST', [
            'building_name' => 'Tower A',
            'building_type' => 'tower',
        ]);
        $parentRequest->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $parent = $controller->storeBuilding($parentRequest, self::PROJECT_A, new TenantContext($parentRequest));
        $parentId = (int) $parent->getData(true)['data']['id'];

        $wingRequest = Request::create('/api/website/v1/projects/'.self::PROJECT_A.'/buildings', 'POST', [
            'building_name' => 'Wing A',
            'building_type' => 'wing',
            'parent_building_id' => $parentId,
        ]);
        $wingRequest->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $wing = $controller->storeBuilding($wingRequest, self::PROJECT_A, new TenantContext($wingRequest));

        $this->assertSame(201, $wing->getStatusCode());
        $this->assertSame($parentId, (int) $wing->getData(true)['data']['parent_building_id']);
    }

    public function test_wing_cannot_reference_a_parent_from_another_organization(): void
    {
        $parentId = DB::table('project_buildings')->insertGetId([
            'project_id' => 'project-org-b',
            'organization_id' => self::ORG_B,
            'building_name' => 'Tenant B Tower',
            'building_type' => 'tower',
            'construction_status' => 'unknown',
            'ground_floor_included' => true,
            'verification_status' => 'unverified',
        ]);

        $request = Request::create('/api/website/v1/projects/'.self::PROJECT_A.'/buildings', 'POST', [
            'building_name' => 'Unauthorized Wing',
            'building_type' => 'wing',
            'parent_building_id' => $parentId,
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $response = app(ProjectStructureController::class)->storeBuilding($request, self::PROJECT_A, new TenantContext($request));

        $this->assertSame(422, $response->getStatusCode());
        $this->assertSame(1, DB::table('project_buildings')->count());
    }

    public function test_building_creation_rejects_a_project_owned_by_another_organization(): void
    {
        $request = Request::create('/api/website/v1/projects/project-org-b/buildings', 'POST', [
            'building_name' => 'Should Not Be Created',
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(ProjectStructureController::class)->storeBuilding(
            $request,
            'project-org-b',
            new TenantContext($request)
        );

        $this->assertSame(404, $response->getStatusCode());
        $this->assertSame(0, DB::table('project_buildings')->count());
    }
    public function test_building_update_cannot_modify_another_organizations_building(): void
    {
        $id = DB::table('project_buildings')->insertGetId([
            'project_id' => 'project-org-b',
            'organization_id' => self::ORG_B,
            'building_name' => 'Tenant B Tower',
            'building_type' => 'tower',
            'construction_status' => 'unknown',
            'ground_floor_included' => true,
            'verification_status' => 'unverified',
        ]);

        $request = Request::create('/api/website/v1/buildings/'.$id, 'PATCH', [
            'building_name' => 'Unauthorized Tenant A Change',
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(ProjectStructureController::class)->updateBuilding(
            $request,
            $id,
            new TenantContext($request)
        );

        $this->assertSame(404, $response->getStatusCode());
        $this->assertSame('Tenant B Tower', DB::table('project_buildings')->where('id', $id)->value('building_name'));
    }

    public function test_floor_update_cannot_modify_another_organizations_floor(): void
    {
        $buildingId = DB::table('project_buildings')->insertGetId([
            'project_id' => 'project-org-b',
            'organization_id' => self::ORG_B,
            'building_name' => 'Tenant B Tower',
            'building_type' => 'tower',
            'construction_status' => 'unknown',
            'ground_floor_included' => true,
            'verification_status' => 'unverified',
        ]);
        $floorId = DB::table('project_floors')->insertGetId([
            'building_id' => $buildingId,
            'organization_id' => self::ORG_B,
            'floor_label' => 'Original Floor',
            'floor_type' => 'habitable',
            'is_habitable' => true,
        ]);

        $request = Request::create('/api/website/v1/floors/'.$floorId, 'PATCH', [
            'floor_label' => 'Unauthorized Change',
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(ProjectStructureController::class)->updateFloor(
            $request,
            $floorId,
            new TenantContext($request)
        );

        $this->assertSame(404, $response->getStatusCode());
        $this->assertSame('Original Floor', DB::table('project_floors')->where('id', $floorId)->value('floor_label'));
    }

}

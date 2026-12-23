<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\ProjectController;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

final class ProjectStructureUpdateTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();
        foreach (['project_unit_configurations', 'project_floors', 'project_buildings', 'projects'] as $table) {
            Schema::dropIfExists($table);
        }
        Schema::create('projects', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('name');
            $table->string('project_type');
            $table->timestamps();
        });
        Schema::create('project_buildings', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('project_id');
            $table->string('building_name');
            $table->string('building_code')->nullable();
            $table->string('building_type');
            $table->string('construction_status');
            $table->integer('total_floor_count')->nullable();
            $table->boolean('ground_floor_included')->default(true);
            $table->text('notes')->nullable();
            $table->timestamps();
        });
        Schema::create('project_floors', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->unsignedBigInteger('building_id');
            $table->integer('floor_number')->nullable();
            $table->string('floor_label');
            $table->string('floor_type');
            $table->boolean('is_habitable')->default(true);
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->nullable();
        });
        Schema::create('project_unit_configurations', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('project_id');
            $table->unsignedBigInteger('building_id')->nullable();
            $table->unsignedBigInteger('floor_id')->nullable();
            $table->string('configuration_name');
            $table->string('configuration_code')->nullable();
            $table->string('series_label')->nullable();
            $table->decimal('bedroom_count', 5, 2)->nullable();
            $table->decimal('carpet_area_min', 12, 2)->nullable();
            $table->decimal('carpet_area_max', 12, 2)->nullable();
            $table->string('area_unit');
            $table->decimal('price_min', 16, 2)->nullable();
            $table->decimal('price_max', 16, 2)->nullable();
            $table->string('availability_status');
            $table->text('notes')->nullable();
            $table->timestamps();
        });
        DB::table('projects')->insert([
            ['id' => 'project-a', 'organization_id' => self::ORG_A, 'name' => 'Project A', 'project_type' => 'residential', 'created_at' => now(), 'updated_at' => now()],
            ['id' => 'project-b', 'organization_id' => self::ORG_B, 'name' => 'Project B', 'project_type' => 'residential', 'created_at' => now(), 'updated_at' => now()],
        ]);
        DB::table('project_buildings')->insert([
            ['id' => 10, 'organization_id' => self::ORG_A, 'project_id' => 'project-a', 'building_name' => 'Tower A', 'building_type' => 'tower', 'construction_status' => 'ready', 'ground_floor_included' => true, 'created_at' => now(), 'updated_at' => now()],
            ['id' => 20, 'organization_id' => self::ORG_B, 'project_id' => 'project-b', 'building_name' => 'Tower B', 'building_type' => 'tower', 'construction_status' => 'ready', 'ground_floor_included' => true, 'created_at' => now(), 'updated_at' => now()],
        ]);
        DB::table('project_floors')->insert([
            ['id' => 100, 'organization_id' => self::ORG_A, 'building_id' => 10, 'floor_number' => 1, 'floor_label' => '1st', 'floor_type' => 'habitable', 'is_habitable' => true, 'created_at' => now()],
            ['id' => 200, 'organization_id' => self::ORG_B, 'building_id' => 20, 'floor_number' => 1, 'floor_label' => '1st', 'floor_type' => 'habitable', 'is_habitable' => true, 'created_at' => now()],
        ]);
        DB::table('project_unit_configurations')->insert([
            'id' => 1000, 'organization_id' => self::ORG_A, 'project_id' => 'project-a',
            'building_id' => 10, 'floor_id' => 100, 'configuration_name' => '2 BHK',
            'area_unit' => 'sq_ft', 'availability_status' => 'available',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    protected function tearDown(): void
    {
        foreach (['project_unit_configurations', 'project_floors', 'project_buildings', 'projects'] as $table) {
            Schema::dropIfExists($table);
        }
        parent::tearDown();
    }

    private function tenantRequest(string $uri, array $data = []): array
    {
        $request = Request::create($uri, 'PATCH', $data);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        return [$request, new TenantContext($request)];
    }

    public function test_building_update_is_tenant_and_project_scoped(): void
    {
        [$request, $tenant] = $this->tenantRequest('/inventory/projects/project-a/buildings/10', [
            'building_name' => 'Tower A1', 'building_code' => 'A1', 'building_type' => 'tower',
            'construction_status' => 'under_construction', 'total_floor_count' => 18,
            'ground_floor_included' => '1',
        ]);
        $response = app(ProjectController::class)->updateBuilding($request, 'project-a', 10, $tenant);
        $this->assertSame(302, $response->getStatusCode());
        $this->assertSame('Tower A1', DB::table('project_buildings')->where('id', 10)->value('building_name'));

        [$foreignRequest, $foreignTenant] = $this->tenantRequest('/inventory/projects/project-a/buildings/20', [
            'building_name' => 'Tampered', 'building_type' => 'tower', 'construction_status' => 'ready',
        ]);
        try {
            app(ProjectController::class)->updateBuilding($foreignRequest, 'project-a', 20, $foreignTenant);
            $this->fail('Cross-tenant building update should return 404.');
        } catch (HttpException $exception) {
            $this->assertSame(404, $exception->getStatusCode());
        }
        $this->assertSame('Tower B', DB::table('project_buildings')->where('id', 20)->value('building_name'));
    }

    public function test_floor_update_must_belong_to_the_selected_project_and_building(): void
    {
        [$request, $tenant] = $this->tenantRequest('/inventory/projects/project-a/buildings/10/floors/100', [
            'floor_number' => 2, 'floor_label' => '2nd', 'floor_type' => 'habitable', 'is_habitable' => '1',
        ]);
        $response = app(ProjectController::class)->updateFloor($request, 'project-a', 10, 100, $tenant);
        $this->assertSame(302, $response->getStatusCode());
        $this->assertSame('2nd', DB::table('project_floors')->where('id', 100)->value('floor_label'));

        [$foreignRequest, $foreignTenant] = $this->tenantRequest('/inventory/projects/project-a/buildings/10/floors/200', [
            'floor_number' => 9, 'floor_label' => '9th', 'floor_type' => 'habitable',
        ]);
        try {
            app(ProjectController::class)->updateFloor($foreignRequest, 'project-a', 10, 200, $foreignTenant);
            $this->fail('Cross-tenant floor update should return 404.');
        } catch (HttpException $exception) {
            $this->assertSame(404, $exception->getStatusCode());
        }
        $this->assertSame('1st', DB::table('project_floors')->where('id', 200)->value('floor_label'));
    }

    public function test_unit_configuration_update_preserves_project_and_rejects_foreign_floor(): void
    {
        [$request, $tenant] = $this->tenantRequest('/inventory/projects/project-a/unit-configurations/1000', [
            'building_id' => 10, 'floor_id' => 100, 'configuration_name' => '2 BHK Premium',
            'configuration_code' => '2BHK-P', 'series_label' => 'A stack', 'bedroom_count' => 2,
            'carpet_area_min' => 650, 'carpet_area_max' => 700, 'area_unit' => 'sq_ft',
            'price_min' => 21000000, 'price_max' => 23000000, 'availability_status' => 'limited',
            'notes' => 'Updated configuration',
        ]);
        $response = app(ProjectController::class)->updateUnitConfiguration($request, 'project-a', 1000, $tenant);
        $this->assertSame(302, $response->getStatusCode());
        $configuration = DB::table('project_unit_configurations')->where('id', 1000)->first();
        $this->assertSame('project-a', $configuration->project_id);
        $this->assertSame('2 BHK Premium', $configuration->configuration_name);

        [$invalidRequest, $invalidTenant] = $this->tenantRequest('/inventory/projects/project-a/unit-configurations/1000', [
            'building_id' => 10, 'floor_id' => 200, 'configuration_name' => 'Invalid',
            'area_unit' => 'sq_ft', 'availability_status' => 'available',
        ]);
        $response = app(ProjectController::class)->updateUnitConfiguration($invalidRequest, 'project-a', 1000, $invalidTenant);
        $this->assertSame(302, $response->getStatusCode());
        $this->assertSame('2 BHK Premium', DB::table('project_unit_configurations')->where('id', 1000)->value('configuration_name'));
    }
}

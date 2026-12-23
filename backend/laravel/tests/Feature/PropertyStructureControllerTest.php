<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\Api\Website\PropertyStructureController;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class PropertyStructureControllerTest extends TestCase
{
    private const ORG_A = '00000000-0000-4000-8000-000000000001';
    private const ORG_B = '00000000-0000-4000-8000-000000000004';

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('properties');
        Schema::dropIfExists('project_unit_configurations');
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
            $table->timestampTz('archived_at')->nullable();
        });
        Schema::create('project_floors', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->unsignedBigInteger('building_id');
            $table->string('organization_id');
            $table->timestampTz('archived_at')->nullable();
        });
        Schema::create('project_unit_configurations', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->string('project_id');
            $table->string('organization_id');
            $table->unsignedBigInteger('building_id')->nullable();
            $table->unsignedBigInteger('floor_id')->nullable();
            $table->timestampTz('archived_at')->nullable();
        });
        Schema::create('properties', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->string('organization_id');
            $table->boolean('is_deleted')->default(false);
            $table->string('project_id')->nullable();
            $table->unsignedBigInteger('building_id')->nullable();
            $table->unsignedBigInteger('floor_id')->nullable();
            $table->unsignedBigInteger('unit_configuration_id')->nullable();
            $table->timestamp('updated_at')->nullable();
        });

        DB::table('projects')->insert([
            ['id' => 'project-a', 'organization_id' => self::ORG_A],
            ['id' => 'project-b', 'organization_id' => self::ORG_A],
            ['id' => 'project-other-tenant', 'organization_id' => self::ORG_B],
        ]);
        DB::table('project_buildings')->insert([
            ['id' => 10, 'project_id' => 'project-a', 'organization_id' => self::ORG_A],
            ['id' => 12, 'project_id' => 'project-a', 'organization_id' => self::ORG_A],
            ['id' => 11, 'project_id' => 'project-b', 'organization_id' => self::ORG_A],
            ['id' => 20, 'project_id' => 'project-a', 'organization_id' => self::ORG_B],
        ]);
        DB::table('project_floors')->insert([
            ['id' => 100, 'building_id' => 10, 'organization_id' => self::ORG_A],
            ['id' => 120, 'building_id' => 12, 'organization_id' => self::ORG_A],
            ['id' => 110, 'building_id' => 11, 'organization_id' => self::ORG_A],
            ['id' => 200, 'building_id' => 20, 'organization_id' => self::ORG_B],
        ]);
        DB::table('project_unit_configurations')->insert([
            ['id' => 1000, 'project_id' => 'project-a', 'organization_id' => self::ORG_A, 'building_id' => 10, 'floor_id' => 100],
            ['id' => 1100, 'project_id' => 'project-b', 'organization_id' => self::ORG_A, 'building_id' => 11, 'floor_id' => 110],
            ['id' => 2000, 'project_id' => 'project-a', 'organization_id' => self::ORG_B, 'building_id' => 20, 'floor_id' => 200],
        ]);
        DB::table('properties')->insert([
            'id' => 'property-a',
            'organization_id' => self::ORG_A,
            'is_deleted' => false,
            'project_id' => 'project-a',
            'building_id' => 10,
            'floor_id' => 100,
            'unit_configuration_id' => 1000,
        ]);
        DB::table('properties')->insert([
            'id' => 'property-other-tenant',
            'organization_id' => self::ORG_B,
            'is_deleted' => false,
            'project_id' => 'project-a',
            'building_id' => 20,
            'floor_id' => 200,
            'unit_configuration_id' => 2000,
        ]);
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('properties');
        Schema::dropIfExists('project_unit_configurations');
        Schema::dropIfExists('project_floors');
        Schema::dropIfExists('project_buildings');
        Schema::dropIfExists('projects');
        parent::tearDown();
    }

    public function test_property_can_only_link_to_a_consistent_project_building_floor_and_configuration_chain(): void
    {
        $request = Request::create('/api/website/v1/properties/property-a/structure', 'PATCH', [
            'project_id' => 'project-a',
            'building_id' => 10,
            'floor_id' => 100,
            'unit_configuration_id' => 1000,
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(PropertyStructureController::class)->update(
            $request,
            'property-a',
            new TenantContext($request)
        );

        $this->assertSame(200, $response->getStatusCode());
        $this->assertSame(1000, (int) DB::table('properties')->where('id', 'property-a')->value('unit_configuration_id'));

        $invalidRequest = Request::create('/api/website/v1/properties/property-a/structure', 'PATCH', [
            'building_id' => 12,
            'floor_id' => 120,
            'unit_configuration_id' => 1000,
        ]);
        $invalidRequest->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $invalidResponse = app(PropertyStructureController::class)->update(
            $invalidRequest,
            'property-a',
            new TenantContext($invalidRequest)
        );

        $this->assertSame(422, $invalidResponse->getStatusCode());
        $this->assertSame(10, (int) DB::table('properties')->where('id', 'property-a')->value('building_id'));
    }

    public function test_property_structure_api_rejects_archived_building_floor_and_configuration(): void
    {
        DB::table('project_buildings')->where('id', 10)->update(['archived_at' => now()]);
        $buildingRequest = Request::create('/api/website/v1/properties/property-a/structure', 'PATCH', ['building_id' => 10]);
        $buildingRequest->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $buildingResponse = app(PropertyStructureController::class)->update($buildingRequest, 'property-a', new TenantContext($buildingRequest));
        $this->assertSame(422, $buildingResponse->getStatusCode());

        DB::table('project_buildings')->where('id', 10)->update(['archived_at' => null]);
        DB::table('project_floors')->where('id', 100)->update(['archived_at' => now()]);
        $floorRequest = Request::create('/api/website/v1/properties/property-a/structure', 'PATCH', ['floor_id' => 100]);
        $floorRequest->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $floorResponse = app(PropertyStructureController::class)->update($floorRequest, 'property-a', new TenantContext($floorRequest));
        $this->assertSame(422, $floorResponse->getStatusCode());

        DB::table('project_floors')->where('id', 100)->update(['archived_at' => null]);
        DB::table('project_unit_configurations')->where('id', 1000)->update(['archived_at' => now()]);
        $configurationRequest = Request::create('/api/website/v1/properties/property-a/structure', 'PATCH', ['unit_configuration_id' => 1000]);
        $configurationRequest->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $configurationResponse = app(PropertyStructureController::class)->update($configurationRequest, 'property-a', new TenantContext($configurationRequest));
        $this->assertSame(422, $configurationResponse->getStatusCode());
    }

    public function test_changing_project_clears_building_floor_and_unit_configuration_links(): void
    {
        $request = Request::create('/api/website/v1/properties/property-a/structure', 'PATCH', [
            'project_id' => 'project-b',
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(PropertyStructureController::class)->update(
            $request,
            'property-a',
            new TenantContext($request)
        );

        $this->assertSame(200, $response->getStatusCode());
        $property = DB::table('properties')->where('id', 'property-a')->first();
        $this->assertSame('project-b', $property->project_id);
        $this->assertNull($property->building_id);
        $this->assertNull($property->floor_id);
        $this->assertNull($property->unit_configuration_id);
    }

    public function test_property_from_another_organization_is_not_visible_or_mutable(): void
    {
        $request = Request::create('/api/website/v1/properties/property-other-tenant/structure', 'PATCH', [
            'project_id' => 'project-a',
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(PropertyStructureController::class)->update(
            $request,
            'property-other-tenant',
            new TenantContext($request)
        );

        $this->assertSame(404, $response->getStatusCode());
        $this->assertSame('project-a', DB::table('properties')->where('id', 'property-other-tenant')->value('project_id'));
    }
}

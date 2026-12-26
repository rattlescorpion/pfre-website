<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\PropertyController;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class PropertyStoreTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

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
            $table->uuid('organization_id');
            $table->string('name');
            $table->string('district')->nullable();
            $table->string('taluka')->nullable();
            $table->string('village')->nullable();
            $table->string('locality')->nullable();
            $table->string('city')->nullable();
            $table->string('state')->nullable();
            $table->string('postal_code')->nullable();
            $table->string('full_address')->nullable();
            $table->timestamps();
        });

        Schema::create('project_buildings', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->string('project_id');
            $table->uuid('organization_id');
            $table->string('building_name');
            $table->string('building_type')->default('tower');
            $table->timestampTz('archived_at')->nullable();
        });
        Schema::create('project_floors', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->unsignedBigInteger('building_id');
            $table->uuid('organization_id');
            $table->string('floor_label');
            $table->integer('floor_number')->nullable();
            $table->timestampTz('archived_at')->nullable();
        });
        Schema::create('project_unit_configurations', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->string('project_id');
            $table->uuid('organization_id');
            $table->unsignedBigInteger('building_id')->nullable();
            $table->unsignedBigInteger('floor_id')->nullable();
            $table->string('configuration_name');
            $table->timestampTz('archived_at')->nullable();
        });
        Schema::create('properties', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('title');
            $table->string('intent');
            $table->string('property_type');
            $table->string('property_category');
            $table->string('project_id')->nullable();
            $table->unsignedBigInteger('building_id')->nullable();
            $table->unsignedBigInteger('floor_id')->nullable();
            $table->unsignedBigInteger('unit_configuration_id')->nullable();
            $table->string('locality');
            $table->text('address')->nullable();
            $table->string('price_display');
            $table->bigInteger('price_numeric')->default(0);
            $table->string('authority_name');
            $table->text('authority_details');
            $table->string('furnishing');
            $table->string('rental_arrangement');
            $table->boolean('is_deleted')->default(false);
            $table->timestampTz('deleted_at')->nullable();
            $table->timestamps();
        });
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

    public function test_property_creation_requires_and_links_a_project_in_the_same_organization(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-a',
            'organization_id' => self::ORG_A,
            'name' => 'ORCA HEIGHTS',
            'district' => 'Mumbai Suburban',
            'taluka' => 'Borivali',
            'village' => 'Malad',
            'locality' => 'Malad West',
            'city' => 'Mumbai',
            'state' => 'Maharashtra',
            'postal_code' => '400095',
            'full_address' => 'Marve Road, Malad West, Mumbai',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('project_buildings')->insert(['id' => 10, 'project_id' => 'project-a', 'organization_id' => self::ORG_A, 'building_name' => 'B Wing', 'building_type' => 'wing']);
        DB::table('project_floors')->insert(['id' => 100, 'building_id' => 10, 'organization_id' => self::ORG_A, 'floor_label' => '12th Floor', 'floor_number' => 12]);
        DB::table('project_unit_configurations')->insert(['id' => 1000, 'project_id' => 'project-a', 'organization_id' => self::ORG_A, 'building_id' => 10, 'floor_id' => 100, 'configuration_name' => '2 BHK']);

        $request = Request::create('/inventory/properties', 'POST', [
            'name' => '2 BHK Apartment',
            'type' => 'flat_apartment',
            'intent' => 'buy',
            'price' => '12500000',
            'project_id' => 'project-a',
            'building_id' => 10,
            'floor_id' => 100,
            'unit_configuration_id' => 1000,
            'address' => 'Flat 1204, B Wing',
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(PropertyController::class)->store($request, new TenantContext($request));

        $this->assertSame(302, $response->getStatusCode());
        $property = DB::table('properties')->first();
        $this->assertSame(self::ORG_A, $property->organization_id);
        $this->assertSame('project-a', $property->project_id);
        $this->assertSame('Malad West', $property->locality);
        $this->assertSame('Flat 1204, B Wing', $property->address);
        $this->assertSame(10, (int) $property->building_id);
        $this->assertSame(100, (int) $property->floor_id);
        $this->assertSame(1000, (int) $property->unit_configuration_id);
    }


    public function test_property_creation_rejects_a_floor_from_a_different_building(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-a',
            'organization_id' => self::ORG_A,
            'name' => 'Project A',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('project_buildings')->insert([
            ['id' => 10, 'project_id' => 'project-a', 'organization_id' => self::ORG_A, 'building_name' => 'Tower A'],
            ['id' => 11, 'project_id' => 'project-a', 'organization_id' => self::ORG_A, 'building_name' => 'Tower B'],
        ]);
        DB::table('project_floors')->insert([
            'id' => 100, 'building_id' => 11, 'organization_id' => self::ORG_A, 'floor_label' => '10th Floor',
        ]);

        $request = Request::create('/inventory/properties', 'POST', [
            'name' => 'Invalidly linked unit',
            'type' => 'flat_apartment',
            'intent' => 'buy',
            'project_id' => 'project-a',
            'building_id' => 10,
            'floor_id' => 100,
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(PropertyController::class)->store($request, new TenantContext($request));

        $this->assertSame(302, $response->getStatusCode());
        $this->assertSame(0, DB::table('properties')->count());
        $this->assertNotNull(session('errors')->first('floor_id'));
    }

    public function test_legacy_property_create_rejects_archived_building_floor_and_configuration(): void
    {
        DB::table('projects')->insert(['id'=>'project-a','organization_id'=>self::ORG_A,'name'=>'Project A','created_at'=>now(),'updated_at'=>now()]);
        DB::table('project_buildings')->insert(['id'=>10,'project_id'=>'project-a','organization_id'=>self::ORG_A,'building_name'=>'Tower A','archived_at'=>now()]);
        DB::table('project_floors')->insert(['id'=>100,'building_id'=>10,'organization_id'=>self::ORG_A,'floor_label'=>'10th Floor']);
        DB::table('project_unit_configurations')->insert(['id'=>1000,'project_id'=>'project-a','organization_id'=>self::ORG_A,'building_id'=>10,'floor_id'=>100,'configuration_name'=>'2 BHK']);

        $payload = ['name'=>'Test Unit','type'=>'flat_apartment','intent'=>'buy','project_id'=>'project-a','building_id'=>10,'floor_id'=>100,'unit_configuration_id'=>1000];
        $request = Request::create('/inventory/properties','POST',$payload);
        $request->attributes->set('website_tenant',['organization_id'=>self::ORG_A]);
        $response = app(PropertyController::class)->store($request,new TenantContext($request));
        $this->assertSame(302,$response->getStatusCode());
        $this->assertNotNull(session('errors')->first('building_id'));

        DB::table('project_buildings')->where('id',10)->update(['archived_at'=>null]);
        DB::table('project_floors')->where('id',100)->update(['archived_at'=>now()]);
        $request = Request::create('/inventory/properties','POST',$payload);
        $request->attributes->set('website_tenant',['organization_id'=>self::ORG_A]);
        $response = app(PropertyController::class)->store($request,new TenantContext($request));
        $this->assertSame(302,$response->getStatusCode());
        $this->assertNotNull(session('errors')->first('floor_id'));

        DB::table('project_floors')->where('id',100)->update(['archived_at'=>null]);
        DB::table('project_unit_configurations')->where('id',1000)->update(['archived_at'=>now()]);
        $request = Request::create('/inventory/properties','POST',$payload);
        $request->attributes->set('website_tenant',['organization_id'=>self::ORG_A]);
        $response = app(PropertyController::class)->store($request,new TenantContext($request));
        $this->assertSame(302,$response->getStatusCode());
        $this->assertNotNull(session('errors')->first('unit_configuration_id'));
        $this->assertSame(0,DB::table('properties')->count());
    }

    public function test_property_archive_is_soft_and_tenant_scoped(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-a', 'organization_id' => self::ORG_A, 'name' => 'Project A',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('properties')->insert([
            'id' => 'property-a', 'organization_id' => self::ORG_A, 'title' => 'Unit A',
            'intent' => 'buy', 'property_type' => 'flat_apartment', 'property_category' => 'private',
            'project_id' => 'project-a', 'locality' => 'Malad', 'price_display' => 'Price on request',
            'authority_name' => '', 'authority_details' => '', 'furnishing' => '',
            'rental_arrangement' => 'standard_rent', 'is_deleted' => false,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $request = Request::create('/inventory/properties/property-a', 'DELETE');
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $response = app(PropertyController::class)->archive('property-a', new TenantContext($request));
        $this->assertSame(302, $response->getStatusCode());
        $this->assertTrue((bool) DB::table('properties')->where('id', 'property-a')->value('is_deleted'));
        $this->assertNotNull(DB::table('properties')->where('id', 'property-a')->value('deleted_at'));
    }

    public function test_property_creation_rejects_a_project_owned_by_another_organization(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-b',
            'organization_id' => self::ORG_B,
            'name' => 'Other tenant project',
            'district' => 'Other district',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $request = Request::create('/inventory/properties', 'POST', [
            'name' => 'Attempted cross-tenant property',
            'type' => 'flat_apartment',
            'intent' => 'buy',
            'project_id' => 'project-b',
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(PropertyController::class)->store($request, new TenantContext($request));

        $this->assertSame(302, $response->getStatusCode());
        $this->assertSame(0, DB::table('properties')->count());
        $this->assertSame('Select an active project belonging to your organisation.', session('errors')->first('project_id'));
    }
}

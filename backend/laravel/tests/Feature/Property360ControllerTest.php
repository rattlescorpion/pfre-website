<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\Api\Website\Property360Controller;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class Property360ControllerTest extends TestCase
{
    private const ORG_A='11111111-1111-4111-8111-111111111111';
    private const ORG_B='22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();
        foreach(['property_timeline_events','property_area_measurements','properties','projects'] as $table) Schema::dropIfExists($table);
        Schema::create('projects',function(Blueprint $t):void{$t->string('id')->primary();$t->uuid('organization_id');$t->string('name');$t->string('district')->nullable();$t->string('taluka')->nullable();$t->string('village')->nullable();$t->string('city')->nullable();$t->string('state')->nullable();$t->string('postal_code')->nullable();$t->text('full_address')->nullable();});
        Schema::create('properties',function(Blueprint $t):void{$t->string('id')->primary();$t->uuid('organization_id');$t->string('title');$t->string('intent');$t->string('locality')->nullable();$t->text('address')->nullable();$t->string('project_id')->nullable();$t->unsignedBigInteger('building_id')->nullable();$t->unsignedBigInteger('floor_id')->nullable();$t->unsignedBigInteger('unit_configuration_id')->nullable();$t->string('flat_number')->nullable();$t->decimal('carpet_area',12,2)->nullable();$t->decimal('built_up_area',12,2)->nullable();$t->decimal('super_built_up_area',12,2)->nullable();$t->decimal('usable_area',12,2)->nullable();$t->decimal('mofa_area',12,2)->nullable();$t->decimal('builder_area',12,2)->nullable();$t->decimal('plot_area',12,2)->nullable();$t->string('area_type')->nullable();$t->boolean('is_deleted')->default(false);$t->timestamp('created_at')->nullable();$t->timestamp('updated_at')->nullable();});
        Schema::create('property_area_measurements',function(Blueprint $t):void{$t->bigIncrements('id');$t->uuid('organization_id');$t->string('property_id');$t->string('measurement_type');$t->decimal('area_value',20,4);$t->string('area_unit');$t->string('measurement_basis')->nullable();$t->date('measured_on')->nullable();$t->string('source_type');$t->string('source_reference')->nullable();$t->string('verification_status');$t->text('notes')->nullable();$t->timestamp('created_at');$t->uuid('created_by')->nullable();$t->timestamp('superseded_at')->nullable();});
        Schema::create('property_timeline_events',function(Blueprint $t):void{$t->bigIncrements('id');$t->uuid('organization_id');$t->string('property_id');$t->string('event_type');$t->string('title');$t->text('description')->nullable();$t->timestamp('occurred_at');$t->string('source_type')->nullable();$t->string('source_id')->nullable();$t->string('visibility');$t->uuid('created_by')->nullable();$t->timestamp('created_at');});
        DB::table('projects')->insert(['id'=>'project-a','organization_id'=>self::ORG_A,'name'=>'Project A','district'=>'Mumbai Suburban']);
        DB::table('properties')->insert([
            ['id'=>'property-a','organization_id'=>self::ORG_A,'title'=>'A Property','intent'=>'sale','project_id'=>'project-a','is_deleted'=>false],
            ['id'=>'property-b','organization_id'=>self::ORG_B,'title'=>'B Property','intent'=>'sale','project_id'=>null,'is_deleted'=>false],
            ['id'=>'property-deleted','organization_id'=>self::ORG_A,'title'=>'Archived','intent'=>'sale','project_id'=>null,'is_deleted'=>true],
        ]);
    }

    protected function tearDown():void
    {
        foreach(['property_timeline_events','property_area_measurements','properties','projects'] as $table) Schema::dropIfExists($table);
        parent::tearDown();
    }

    private function tenant(string $org):TenantContext{$r=Request::create('/');$r->attributes->set('website_tenant',['organization_id'=>$org,'user_id'=>'33333333-3333-4333-8333-333333333333']);return new TenantContext($r);}

    public function test_property_360_reads_only_active_properties_in_the_current_tenant():void
    {
        $request=Request::create('/api/website/v1/properties/360?limit=100');$request->attributes->set('website_tenant',['organization_id'=>self::ORG_A]);
        $response=app(Property360Controller::class)->index($request,$this->tenant(self::ORG_A));
        $data=$response->getData(true)['data']['properties'];
        $this->assertSame(200,$response->getStatusCode());$this->assertCount(1,$data);$this->assertSame('property-a',$data[0]['id']);$this->assertSame('Mumbai Suburban',$data[0]['project_district']);
    }

    public function test_measurements_supersede_previous_values_and_timeline_is_internal():void
    {
        $controller=app(Property360Controller::class);$tenant=$this->tenant(self::ORG_A);
        foreach([450,455] as $area){
            $request=Request::create('/','POST',['measurement_type'=>'carpet','area_value'=>$area,'area_unit'=>'sq_ft','source_type'=>'user_reported']);
            $request->attributes->set('website_tenant',['organization_id'=>self::ORG_A,'user_id'=>'33333333-3333-4333-8333-333333333333']);
            $saved=$controller->storeMeasurement($request,'property-a',$tenant);
            $this->assertSame(201,$saved->getStatusCode());
        }
        $this->assertSame(1,DB::table('property_area_measurements')->whereNull('superseded_at')->count());
        $this->assertSame(1,DB::table('property_area_measurements')->whereNotNull('superseded_at')->count());

        $eventRequest=Request::create('/','POST',['event_type'=>'agreement_registered','title'=>'Agreement registered','visibility'=>'internal']);
        $eventRequest->attributes->set('website_tenant',['organization_id'=>self::ORG_A,'user_id'=>'33333333-3333-4333-8333-333333333333']);
        $event=$controller->storeTimelineEvent($eventRequest,'property-a',$tenant);
        $this->assertSame(201,$event->getStatusCode());
        $this->assertSame('internal',DB::table('property_timeline_events')->value('visibility'));
    }

    public function test_another_tenants_property_cannot_be_read_or_modified():void
    {
        $tenant=$this->tenant(self::ORG_A);$controller=app(Property360Controller::class);
        $show=$controller->show('property-b',Request::create('/'),$tenant);
        $this->assertSame(404,$show->getStatusCode());
        $request=Request::create('/','POST',['measurement_type'=>'carpet','area_value'=>500]);
        $request->attributes->set('website_tenant',['organization_id'=>self::ORG_A]);
        $write=$controller->storeMeasurement($request,'property-b',$tenant);
        $this->assertSame(404,$write->getStatusCode());
        $this->assertSame(0,DB::table('property_area_measurements')->count());
    }
}

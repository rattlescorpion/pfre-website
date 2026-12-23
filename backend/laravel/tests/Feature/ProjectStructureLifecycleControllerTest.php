<?php

declare(strict_types=1);

namespace Tests\\Feature;

use App\\Http\\Controllers\\Api\\Website\\ProjectStructureLifecycleController;
use App\\Tenancy\\TenantContext;
use Illuminate\\Database\\Schema\\Blueprint;
use Illuminate\\Http\\Request;
use Illuminate\\Support\\Facades\\DB;
use Illuminate\\Support\\Facades\\Schema;
use Tests\\TestCase;

final class ProjectStructureLifecycleControllerTest extends TestCase
{
    private const ORG = '00000000-0000-4000-8000-000000000001';
    private const OTHER_ORG = '00000000-0000-4000-8000-000000000002';
    private const USER = '00000000-0000-4000-8000-000000000003';
    private const MEMBERSHIP = '00000000-0000-4000-8000-000000000004';
    private const PROJECT = 'project-a';

    protected function setUp(): void
    {
        parent::setUp();
        foreach (['website_audit_events','properties','project_unit_configurations','project_floors','project_buildings','projects'] as $table) Schema::dropIfExists($table);

        Schema::create('projects', function (Blueprint $t): void {
            $t->string('id')->primary(); $t->string('organization_id');
        });
        Schema::create('project_buildings', function (Blueprint $t): void {
            $t->bigIncrements('id'); $t->string('organization_id'); $t->string('project_id');
            $t->unsignedBigInteger('parent_building_id')->nullable(); $t->timestampTz('archived_at')->nullable();
            $t->uuid('archived_by_user_id')->nullable(); $t->text('archive_reason')->nullable(); $t->timestamp('updated_at')->nullable();
        });
        Schema::create('project_floors', function (Blueprint $t): void {
            $t->bigIncrements('id'); $t->string('organization_id'); $t->unsignedBigInteger('building_id');
            $t->timestampTz('archived_at')->nullable(); $t->uuid('archived_by_user_id')->nullable(); $t->text('archive_reason')->nullable();
        });
        Schema::create('project_unit_configurations', function (Blueprint $t): void {
            $t->bigIncrements('id'); $t->string('organization_id'); $t->string('project_id');
            $t->unsignedBigInteger('building_id')->nullable(); $t->unsignedBigInteger('floor_id')->nullable();
            $t->timestampTz('archived_at')->nullable(); $t->uuid('archived_by_user_id')->nullable(); $t->text('archive_reason')->nullable(); $t->timestamp('updated_at')->nullable();
        });
        Schema::create('properties', function (Blueprint $t): void {
            $t->bigIncrements('id'); $t->string('organization_id'); $t->string('project_id');
            $t->unsignedBigInteger('building_id')->nullable(); $t->unsignedBigInteger('floor_id')->nullable();
            $t->unsignedBigInteger('unit_configuration_id')->nullable(); $t->boolean('is_deleted')->default(false);
        });
        Schema::create('website_audit_events', function (Blueprint $t): void {
            $t->bigIncrements('id'); $t->string('organization_id'); $t->string('user_id'); $t->string('membership_id');
            $t->string('action_key'); $t->string('entity_type'); $t->text('entity_id')->nullable();
            $t->string('http_method'); $t->text('request_path'); $t->string('request_id')->nullable();
            $t->integer('status_code'); $t->string('ip_address')->nullable(); $t->text('user_agent')->nullable();
            $t->text('metadata'); $t->timestamp('created_at');
        });
        DB::table('projects')->insert(['id' => self::PROJECT, 'organization_id' => self::ORG]);
    }

    protected function tearDown(): void
    {
        foreach (['website_audit_events','properties','project_unit_configurations','project_floors','project_buildings','projects'] as $table) Schema::dropIfExists($table);
        parent::tearDown();
    }

    private function request(string $path, array $input = []): array
    {
        $request = Request::create($path, 'POST', $input);
        $request->attributes->set('website_tenant', [
            'organization_id' => self::ORG, 'user_id' => self::USER, 'membership_id' => self::MEMBERSHIP,
        ]);
        return [$request, new TenantContext($request)];
    }

    public function test_unit_configuration_archive_is_blocked_by_active_property_and_audited_after_property_archive(): void
    {
        $building = DB::table('project_buildings')->insertGetId(['organization_id'=>self::ORG,'project_id'=>self::PROJECT]);
        $config = DB::table('project_unit_configurations')->insertGetId(['organization_id'=>self::ORG,'project_id'=>self::PROJECT,'building_id'=>$building]);
        DB::table('properties')->insert(['organization_id'=>self::ORG,'project_id'=>self::PROJECT,'building_id'=>$building,'unit_configuration_id'=>$config,'is_deleted'=>false]);

        [$request,$tenant] = $this->request('/api/website/v1/unit-configurations/'.$config.'/archive', ['reason'=>'No longer offered']);
        $blocked = app(ProjectStructureLifecycleController::class)->archiveUnitConfiguration($request,$config,$tenant);
        $this->assertSame(409,$blocked->getStatusCode());

        DB::table('properties')->where('unit_configuration_id',$config)->update(['is_deleted'=>true]);
        [$request,$tenant] = $this->request('/api/website/v1/unit-configurations/'.$config.'/archive', ['reason'=>'No longer offered']);
        $archived = app(ProjectStructureLifecycleController::class)->archiveUnitConfiguration($request,$config,$tenant);
        $this->assertSame(200,$archived->getStatusCode());
        $this->assertNotNull(DB::table('project_unit_configurations')->where('id',$config)->value('archived_at'));
        $this->assertSame(1,DB::table('website_audit_events')->where('action_key','project_structure:archive')->count());
    }

    public function test_floor_and_building_archive_require_children_to_be_archived_first(): void
    {
        $building = DB::table('project_buildings')->insertGetId(['organization_id'=>self::ORG,'project_id'=>self::PROJECT]);
        $floor = DB::table('project_floors')->insertGetId(['organization_id'=>self::ORG,'building_id'=>$building]);
        $config = DB::table('project_unit_configurations')->insertGetId(['organization_id'=>self::ORG,'project_id'=>self::PROJECT,'building_id'=>$building,'floor_id'=>$floor]);

        [$request,$tenant] = $this->request('/floors/'.$floor.'/archive');
        $this->assertSame(409,app(ProjectStructureLifecycleController::class)->archiveFloor($request,$floor,$tenant)->getStatusCode());

        DB::table('project_unit_configurations')->where('id',$config)->update(['archived_at'=>now()]);
        [$request,$tenant] = $this->request('/floors/'.$floor.'/archive');
        $this->assertSame(200,app(ProjectStructureLifecycleController::class)->archiveFloor($request,$floor,$tenant)->getStatusCode());

        [$request,$tenant] = $this->request('/buildings/'.$building.'/archive');
        $this->assertSame(409,app(ProjectStructureLifecycleController::class)->archiveBuilding($request,$building,$tenant)->getStatusCode());
        DB::table('project_floors')->where('id',$floor)->update(['archived_at'=>now()]);
        [$request,$tenant] = $this->request('/buildings/'.$building.'/archive');
        $this->assertSame(200,app(ProjectStructureLifecycleController::class)->archiveBuilding($request,$building,$tenant)->getStatusCode());
    }

    public function test_restore_requires_parent_to_be_active_and_cross_tenant_records_are_hidden(): void
    {
        $parent = DB::table('project_buildings')->insertGetId(['organization_id'=>self::ORG,'project_id'=>self::PROJECT,'archived_at'=>now()]);
        $child = DB::table('project_buildings')->insertGetId(['organization_id'=>self::ORG,'project_id'=>self::PROJECT,'parent_building_id'=>$parent,'archived_at'=>now()]);
        [$request,$tenant] = $this->request('/buildings/'.$child.'/restore');
        $this->assertSame(409,app(ProjectStructureLifecycleController::class)->restoreBuilding($request,$child,$tenant)->getStatusCode());

        DB::table('project_buildings')->where('id',$parent)->update(['archived_at'=>null]);
        [$request,$tenant] = $this->request('/buildings/'.$child.'/restore');
        $this->assertSame(200,app(ProjectStructureLifecycleController::class)->restoreBuilding($request,$child,$tenant)->getStatusCode());

        $foreign = DB::table('project_buildings')->insertGetId(['organization_id'=>self::OTHER_ORG,'project_id'=>'foreign']);
        [$request,$tenant] = $this->request('/buildings/'.$foreign.'/archive');
        $this->assertSame(404,app(ProjectStructureLifecycleController::class)->archiveBuilding($request,$foreign,$tenant)->getStatusCode());
    }
}

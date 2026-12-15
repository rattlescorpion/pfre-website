<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\Api\Website\ProjectPhaseController;
use App\Repositories\Neon\ProjectPhaseRepository;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class ProjectPhaseControllerTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();
        foreach (['project_phase_professional_links','project_phase_approvals','project_phases','companies','contacts','projects'] as $table) Schema::dropIfExists($table);
        Schema::create('projects', function (Blueprint $t): void { $t->string('id')->primary(); $t->uuid('organization_id'); });
        Schema::create('contacts', function (Blueprint $t): void { $t->string('id')->primary(); $t->uuid('organization_id'); $t->timestamp('deleted_at')->nullable(); });
        Schema::create('companies', function (Blueprint $t): void { $t->uuid('id')->primary(); $t->uuid('organization_id'); $t->timestamp('deleted_at')->nullable(); });
        Schema::create('project_phases', function (Blueprint $t): void {
            $t->uuid('id')->primary(); $t->uuid('organization_id'); $t->string('project_id'); $t->string('phase_name');
            $t->integer('phase_number')->nullable(); $t->string('phase_status'); $t->uuid('promoter_company_id')->nullable();
            $t->string('rera_authority'); $t->string('rera_registration_number')->nullable(); $t->date('rera_registration_date')->nullable();
            $t->date('proposed_completion_date')->nullable(); $t->date('actual_completion_date')->nullable(); $t->date('commencement_date')->nullable();
            $t->date('possession_date')->nullable(); $t->string('source_reference')->nullable(); $t->string('verification_status'); $t->text('notes')->nullable();
            $t->timestamp('created_at'); $t->timestamp('updated_at'); $t->timestamp('deleted_at')->nullable();
        });
        Schema::create('project_phase_approvals', function (Blueprint $t): void {
            $t->bigIncrements('id'); $t->uuid('organization_id'); $t->uuid('phase_id'); $t->string('approval_type'); $t->string('issuing_authority');
            $t->string('reference_number')->nullable(); $t->date('issued_on')->nullable(); $t->date('valid_until')->nullable(); $t->string('status');
            $t->string('verification_status'); $t->text('document_ref')->nullable(); $t->string('source_reference')->nullable(); $t->text('notes')->nullable();
            $t->timestamp('created_at'); $t->timestamp('updated_at'); $t->timestamp('deleted_at')->nullable();
        });
        Schema::create('project_phase_professional_links', function (Blueprint $t): void {
            $t->bigIncrements('id'); $t->uuid('organization_id'); $t->uuid('phase_id'); $t->string('contact_id')->nullable(); $t->uuid('company_id')->nullable();
            $t->string('professional_role'); $t->string('registration_number')->nullable(); $t->date('valid_from')->nullable(); $t->date('valid_to')->nullable();
            $t->string('verification_status'); $t->string('source_reference')->nullable(); $t->text('notes')->nullable(); $t->timestamp('created_at'); $t->timestamp('deleted_at')->nullable();
        });
        DB::table('projects')->insert([['id'=>'project-a','organization_id'=>self::ORG_A],['id'=>'project-b','organization_id'=>self::ORG_B]]);
        DB::table('contacts')->insert([['id'=>'contact-a','organization_id'=>self::ORG_A],['id'=>'contact-b','organization_id'=>self::ORG_B]]);
    }

    protected function tearDown(): void
    {
        foreach (['project_phase_professional_links','project_phase_approvals','project_phases','companies','contacts','projects'] as $table) Schema::dropIfExists($table);
        parent::tearDown();
    }

    private function tenant(string $org): TenantContext
    {
        $request=Request::create('/'); $request->attributes->set('website_tenant',['organization_id'=>$org]); return new TenantContext($request);
    }

    public function test_phase_creation_and_nested_records_are_tenant_scoped(): void
    {
        $controller=app(ProjectPhaseController::class); $tenant=$this->tenant(self::ORG_A);
        $request=Request::create('/','POST',['phase_name'=>'Tower A','phase_status'=>'registered','rera_registration_number'=>'P51900000000']);
        $request->attributes->set('website_tenant',['organization_id'=>self::ORG_A]);
        $created=$controller->store($request,'project-a',$tenant,new ProjectPhaseRepository($tenant));
        $this->assertSame(201,$created->getStatusCode());
        $phaseId=$created->getData(true)['data']['id'];
        $this->assertSame('project-a',$created->getData(true)['data']['project_id']);

        $approvalRequest=Request::create('/','POST',['approval_type'=>'Commencement Certificate','issuing_authority'=>'Municipal Authority']);
        $approvalRequest->attributes->set('website_tenant',['organization_id'=>self::ORG_A]);
        $approval=$controller->storeApproval($approvalRequest,$phaseId,$tenant,new ProjectPhaseRepository($tenant));
        $this->assertSame(201,$approval->getStatusCode());

        $professionalRequest=Request::create('/','POST',['contact_id'=>'contact-b','professional_role'=>'Architect']);
        $professionalRequest->attributes->set('website_tenant',['organization_id'=>self::ORG_A]);
        $professional=$controller->storeProfessional($professionalRequest,$phaseId,$tenant,new ProjectPhaseRepository($tenant));
        $this->assertSame(422,$professional->getStatusCode());
        $this->assertSame(0,DB::table('project_phase_professional_links')->count());

        $listRequest=Request::create('/?limit=100'); $listRequest->attributes->set('website_tenant',['organization_id'=>self::ORG_B]);
        $list=app(ProjectPhaseController::class)->index($listRequest,'project-a',$this->tenant(self::ORG_B),new ProjectPhaseRepository($this->tenant(self::ORG_B)));
        $this->assertSame(404,$list->getStatusCode());
    }
}

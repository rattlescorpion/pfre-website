<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Repositories\Neon\TeamMemberRepository;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class TeamMemberRepositoryTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('pfre_team_members');
        Schema::create('pfre_team_members', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->string('employee_code');
            $table->string('full_name');
            $table->string('email')->nullable();
            $table->string('phone')->nullable();
            $table->string('job_title')->nullable();
            $table->string('department')->nullable();
            $table->string('role_key')->default('team_member');
            $table->string('status')->default('active');
            $table->uuid('organization_id');
            $table->timestamp('created_at')->nullable();
            $table->timestamp('updated_at')->nullable();
        });
    }

    public function test_directory_reads_are_scoped_to_the_current_organization(): void
    {
        $this->insertMember(self::ORG_A, 'PFRE-A01', 'Organization A Member');
        $this->insertMember(self::ORG_B, 'PFRE-B01', 'Organization B Member');

        $repository = new TeamMemberRepository($this->tenant(self::ORG_A));
        $members = $repository->list();

        $this->assertCount(1, $members);
        $this->assertSame('PFRE-A01', $members->first()->employee_code);
        $this->assertSame('Organization A Member', $members->first()->full_name);
    }

    public function test_directory_repository_exposes_only_approved_fields(): void
    {
        $this->insertMember(self::ORG_A, 'PFRE-A02', 'Directory Member');

        $repository = new TeamMemberRepository($this->tenant(self::ORG_A));
        $member = (array) $repository->list()->first();

        $this->assertArrayHasKey('employee_code', $member);
        $this->assertArrayHasKey('full_name', $member);
        $this->assertArrayNotHasKey('organization_id', $member);
        $this->assertArrayNotHasKey('password', $member);
        $this->assertArrayNotHasKey('pan_number', $member);
    }

    public function test_active_sales_agent_query_filters_status_and_department(): void
    {
        $this->insertMember(self::ORG_A, 'PFRE-A03', 'Active Sales', 'sales', 'active');
        $this->insertMember(self::ORG_A, 'PFRE-A04', 'Inactive Sales', 'sales', 'inactive');
        $this->insertMember(self::ORG_A, 'PFRE-A05', 'Active Accounts', 'accounts', 'active');

        $repository = new TeamMemberRepository($this->tenant(self::ORG_A));
        $agents = $repository->activeSalesAgents();

        $this->assertCount(1, $agents);
        $this->assertSame('Active Sales', $agents->first()->full_name);
    }

    private function tenant(string $organizationId): TenantContext
    {
        $request = Request::create('/');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationId]);

        return new TenantContext($request);
    }

    private function insertMember(
        string $organizationId,
        string $employeeCode,
        string $fullName,
        string $department = 'sales',
        string $status = 'active'
    ): void {
        DB::table('pfre_team_members')->insert([
            'employee_code' => $employeeCode,
            'full_name' => $fullName,
            'department' => $department,
            'status' => $status,
            'organization_id' => $organizationId,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}

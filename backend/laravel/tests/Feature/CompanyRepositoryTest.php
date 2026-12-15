<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Repositories\Neon\CompanyRepository;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class CompanyRepositoryTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();

        foreach ([
            'company_endpoint_assignments', 'communication_endpoints',
            'project_company_links', 'contact_company_links',
            'company_branch_links', 'branches', 'company_registrations', 'companies',
        ] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::create('companies', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('legal_name');
            $table->string('trade_name')->nullable();
            $table->string('short_name')->nullable();
            $table->string('entity_type');
            $table->string('business_status');
            $table->date('incorporation_date')->nullable();
            $table->string('jurisdiction')->nullable();
            $table->string('website')->nullable();
            $table->string('industry_code')->nullable();
            $table->text('business_description')->nullable();
            $table->json('registered_address')->nullable();
            $table->json('former_names')->nullable();
            $table->string('source_reference')->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->timestamps();
        });

        Schema::create('company_registrations', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->uuid('company_id');
            $table->string('registration_type');
            $table->string('registration_number');
            $table->string('jurisdiction')->nullable();
            $table->string('state_code')->nullable();
            $table->date('issued_on')->nullable();
            $table->date('expires_on')->nullable();
            $table->string('status');
            $table->timestamp('verified_at')->nullable();
            $table->string('verification_source')->nullable();
            $table->text('document_ref')->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->timestamps();
        });

        Schema::create('branches', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('branch_code');
            $table->string('name');
            $table->string('branch_type');
            $table->string('status');
            $table->json('address')->nullable();
            $table->timestamps();
        });

        Schema::create('company_branch_links', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->uuid('company_id');
            $table->uuid('branch_id');
            $table->string('branch_role')->nullable();
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('contact_company_links', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('contact_id');
            $table->uuid('company_id');
            $table->string('relationship_type');
            $table->string('designation')->nullable();
            $table->string('department')->nullable();
            $table->decimal('ownership_percentage', 5, 2)->nullable();
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable();
            $table->boolean('is_primary')->default(false);
            $table->string('verification_status')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->timestamps();
        });

        Schema::create('project_company_links', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('project_id');
            $table->uuid('company_id');
            $table->string('relationship_type');
            $table->boolean('is_primary_promoter')->default(false);
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable();
            $table->string('verification_status')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->timestamps();
        });

        Schema::create('communication_endpoints', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('endpoint_type');
            $table->binary('normalized_hash')->nullable();
            $table->binary('encrypted_value')->nullable();
            $table->string('masked_value');
            $table->timestamps();
        });

        Schema::create('company_endpoint_assignments', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->uuid('company_id');
            $table->uuid('endpoint_id');
            $table->string('endpoint_type');
            $table->string('label')->nullable();
            $table->boolean('is_primary')->default(false);
            $table->timestamp('verified_at')->nullable();
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable();
            $table->timestamp('created_at')->nullable();
        });
    }

    protected function tearDown(): void
    {
        foreach ([
            'company_endpoint_assignments', 'communication_endpoints',
            'project_company_links', 'contact_company_links',
            'company_branch_links', 'branches', 'company_registrations', 'companies',
        ] as $table) {
            Schema::dropIfExists($table);
        }

        parent::tearDown();
    }

    public function test_company_list_is_tenant_scoped_filters_and_paginates(): void
    {
        $this->insertCompany(self::ORG_A, 'Aster Trading');
        $this->insertCompany(self::ORG_A, 'Blue Services');
        $this->insertCompany(self::ORG_B, 'Aster Other Tenant');

        $result = $this->repository(self::ORG_A)->paginateCompanies(1, 1, 'aster', 'private_limited', 'active');

        $this->assertSame(1, $result['meta']['total']);
        $this->assertSame(1, $result['meta']['current_page']);
        $this->assertSame('Aster Trading', $result['data'][0]['legal_name']);
        $this->assertArrayNotHasKey('notes', $result['data'][0]);
        $this->assertArrayNotHasKey('source_reference', $result['data'][0]);
    }

    public function test_detail_masks_registration_and_never_returns_endpoint_ciphertext(): void
    {
        $companyId = $this->insertCompany(self::ORG_A, 'Aster Trading');
        $otherCompanyId = $this->insertCompany(self::ORG_B, 'Other Tenant');
        DB::table('company_registrations')->insert([
            'organization_id' => self::ORG_A,
            'company_id' => $companyId,
            'registration_type' => 'GSTIN',
            'registration_number' => '27ABCDE1234F1Z5',
            'jurisdiction' => 'IN-MH',
            'status' => 'verified',
        ]);
        $endpointId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        DB::table('communication_endpoints')->insert([
            'id' => $endpointId,
            'endpoint_type' => 'email',
            'encrypted_value' => 'ciphertext-must-not-leak',
            'masked_value' => 's***@example.com',
        ]);
        DB::table('company_endpoint_assignments')->insert([
            'organization_id' => self::ORG_A,
            'company_id' => $companyId,
            'endpoint_id' => $endpointId,
            'endpoint_type' => 'email',
            'is_primary' => true,
        ]);
        DB::table('company_registrations')->insert([
            'organization_id' => self::ORG_B,
            'company_id' => $otherCompanyId,
            'registration_type' => 'GSTIN',
            'registration_number' => '29OTHER1234F1Z5',
            'status' => 'verified',
        ]);

        $detail = $this->repository(self::ORG_A)->detail($companyId);

        $this->assertNotNull($detail);
        $this->assertSame('***********F1Z5', $detail['registrations'][0]['registration_number_masked']);
        $this->assertArrayNotHasKey('registration_number', $detail['registrations'][0]);
        $this->assertSame('s***@example.com', $detail['communication'][0]['masked_value']);
        $serialized = json_encode($detail, JSON_THROW_ON_ERROR);
        $this->assertStringNotContainsString('ciphertext-must-not-leak', $serialized);
        $this->assertStringNotContainsString('27ABCDE1234F1Z5', $serialized);
        $this->assertCount(1, $detail['registrations']);
    }

    public function test_soft_deleted_and_cross_tenant_companies_are_not_readable(): void
    {
        $activeId = $this->insertCompany(self::ORG_A, 'Active Company');
        $deletedId = $this->insertCompany(self::ORG_A, 'Deleted Company');
        $foreignId = $this->insertCompany(self::ORG_B, 'Foreign Company');
        DB::table('companies')->where('id', $deletedId)->update(['deleted_at' => now()]);

        $repository = $this->repository(self::ORG_A);

        $this->assertSame(1, $repository->paginateCompanies()['meta']['total']);
        $this->assertNull($repository->detail($deletedId));
        $this->assertNull($repository->detail($foreignId));
        $this->assertNotNull($repository->detail($activeId));
    }

    private function insertCompany(string $organizationId, string $name): string
    {
        $id = (string) \Illuminate\Support\Str::uuid();
        DB::table('companies')->insert([
            'id' => $id,
            'organization_id' => $organizationId,
            'legal_name' => $name,
            'entity_type' => 'private_limited',
            'business_status' => 'active',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $id;
    }

    private function repository(string $organizationId): CompanyRepository
    {
        $request = Request::create('/');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationId]);

        return new CompanyRepository(new TenantContext($request));
    }
}

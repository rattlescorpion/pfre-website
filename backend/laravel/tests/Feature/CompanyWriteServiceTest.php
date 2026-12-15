<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Companies\CompanyWriteService;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class CompanyWriteServiceTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();
        Schema::dropIfExists('companies');
        Schema::create('companies', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('legal_name');
            $table->string('trade_name')->nullable();
            $table->string('short_name')->nullable();
            $table->string('entity_type');
            $table->string('business_status')->default('active');
            $table->date('incorporation_date')->nullable();
            $table->string('jurisdiction')->nullable();
            $table->string('website')->nullable();
            $table->string('industry_code')->nullable();
            $table->text('business_description')->nullable();
            $table->json('registered_address')->default('{}');
            $table->json('former_names')->default('[]');
            $table->string('source_reference')->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->timestamps();
        });
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('companies');
        parent::tearDown();
    }

    public function test_create_is_tenant_scoped_and_returns_only_allowlisted_fields(): void
    {
        $result = $this->service()->create($this->tenant(self::ORG_A), [
            'legal_name' => '  Aster Trading Private Limited ',
            'entity_type' => 'private_limited',
            'registered_address' => ['city' => 'Mumbai', 'country' => 'India'],
            'notes' => 'must not be accepted',
            'pan_number' => 'ABCDE1234F',
        ]);

        $this->assertTrue($result['created']);
        $this->assertSame('Aster Trading Private Limited', $result['company']['legal_name']);
        $this->assertArrayNotHasKey('notes', $result['company']);
        $this->assertArrayNotHasKey('pan_number', $result['company']);
        $this->assertSame(self::ORG_A, DB::table('companies')->where('id', $result['company']['id'])->value('organization_id'));
        $this->assertSame(0, DB::table('companies')->where('organization_id', self::ORG_B)->count());
    }

    public function test_duplicate_legal_name_requires_explicit_confirmation_and_never_auto_merges(): void
    {
        $first = $this->service()->create($this->tenant(self::ORG_A), [
            'legal_name' => 'Aster Trading',
            'entity_type' => 'private_limited',
        ]);
        $duplicate = $this->service()->create($this->tenant(self::ORG_A), [
            'legal_name' => ' ASTER TRADING ',
            'entity_type' => 'private_limited',
        ]);

        $this->assertFalse($duplicate['created']);
        $this->assertCount(1, $duplicate['duplicates']);
        $confirmed = $this->service()->create($this->tenant(self::ORG_A), [
            'legal_name' => 'Aster Trading',
            'entity_type' => 'private_limited',
        ], true);
        $this->assertTrue($confirmed['created']);
        $this->assertNotSame($first['company']['id'], $confirmed['company']['id']);
        $this->assertSame(2, DB::table('companies')->where('organization_id', self::ORG_A)->count());
    }

    public function test_update_is_tenant_scoped_and_duplicate_guard_excludes_current_record(): void
    {
        $created = $this->service()->create($this->tenant(self::ORG_A), [
            'legal_name' => 'Aster Trading',
            'entity_type' => 'private_limited',
        ]);
        $id = $created['company']['id'];

        $foreign = $this->service()->update($this->tenant(self::ORG_B), $id, ['legal_name' => 'Intrusion']);
        $this->assertNull($foreign);
        $updated = $this->service()->update($this->tenant(self::ORG_A), $id, ['trade_name' => 'Aster']);
        $this->assertTrue($updated['updated']);
        $this->assertSame('Aster', $updated['company']['trade_name']);
        $sameName = $this->service()->update($this->tenant(self::ORG_A), $id, ['legal_name' => 'ASTER TRADING']);
        $this->assertTrue($sameName['updated']);

        $other = $this->service()->create($this->tenant(self::ORG_A), [
            'legal_name' => 'Blue Services',
            'entity_type' => 'llp',
        ]);
        $conflict = $this->service()->update($this->tenant(self::ORG_A), $other['company']['id'], ['legal_name' => 'ASTER TRADING']);
        $this->assertFalse($conflict['updated']);
        $this->assertSame('Blue Services', DB::table('companies')->where('id', $other['company']['id'])->value('legal_name'));
    }

    public function test_archived_companies_are_not_duplicate_candidates_or_updatable(): void
    {
        $created = $this->service()->create($this->tenant(self::ORG_A), [
            'legal_name' => 'Archived Company',
            'entity_type' => 'llp',
        ]);
        $id = $created['company']['id'];
        DB::table('companies')->where('id', $id)->update(['deleted_at' => now()]);

        $replacement = $this->service()->create($this->tenant(self::ORG_A), [
            'legal_name' => 'Archived Company',
            'entity_type' => 'llp',
        ]);
        $this->assertTrue($replacement['created']);
        $this->assertNull($this->service()->update($this->tenant(self::ORG_A), $id, ['trade_name' => 'No']));
    }

    private function service(): CompanyWriteService
    {
        return new CompanyWriteService();
    }

    private function tenant(string $organizationId): TenantContext
    {
        $request = Request::create('/');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationId]);
        return new TenantContext($request);
    }
}

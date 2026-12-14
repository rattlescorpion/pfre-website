<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Repositories\Neon\ContactRepository;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

final class ContactRepositoryTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();
        Schema::dropIfExists('contacts');
        Schema::create('contacts', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('prefix')->nullable();
            $table->string('first_name');
            $table->string('last_name')->nullable();
            $table->string('display_name');
            $table->string('nickname')->nullable();
            $table->string('company')->nullable();
            $table->string('primary_phone')->default('');
            $table->string('wa_phone')->nullable();
            $table->string('email')->nullable();
            $table->date('birthday')->nullable();
            $table->date('anniversary')->nullable();
            $table->string('contact_type')->nullable();
            $table->string('budget_range')->nullable();
            $table->text('address')->nullable();
            $table->string('city')->nullable();
            $table->text('notes')->nullable();
            $table->boolean('vip_starred')->default(false);
            $table->string('life_status')->default('unknown');
            $table->date('death_date')->nullable();
            $table->unsignedBigInteger('assigned_team_member_id')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->timestamps();
        });
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('contacts');
        parent::tearDown();
    }

    public function test_list_and_find_are_tenant_scoped_and_exclude_archived_contacts(): void
    {
        $activeId = $this->insertContact(self::ORG_A, 'Active Contact');
        $archivedId = $this->insertContact(self::ORG_A, 'Archived Contact');
        $foreignId = $this->insertContact(self::ORG_B, 'Foreign Contact');
        DB::table('contacts')->where('id', $archivedId)->update(['deleted_at' => now()]);

        $repository = $this->repository(self::ORG_A);
        $rows = $repository->list(100)->all();

        $this->assertCount(1, $rows);
        $this->assertSame($activeId, $rows[0]->id);
        $this->assertNotNull($repository->find($activeId));
        $this->assertNull($repository->find($archivedId));
        $this->assertNull($repository->find($foreignId));
    }

    private function insertContact(string $organizationId, string $name): string
    {
        $id = (string) Str::uuid();
        DB::table('contacts')->insert([
            'id' => $id,
            'organization_id' => $organizationId,
            'first_name' => $name,
            'display_name' => $name,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $id;
    }

    private function repository(string $organizationId): ContactRepository
    {
        $request = Request::create('/');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationId]);

        return new ContactRepository(new TenantContext($request));
    }
}

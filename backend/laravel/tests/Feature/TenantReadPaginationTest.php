<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Repositories\Neon\ProjectRepository;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class TenantReadPaginationTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('projects');
        Schema::create('projects', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('name');
            $table->timestamp('created_at')->nullable();
        });

        DB::table('projects')->insert([
            ['id' => 'a-new', 'organization_id' => self::ORG_A, 'name' => 'A newest', 'created_at' => '2026-12-24 12:00:00'],
            ['id' => 'a-middle', 'organization_id' => self::ORG_A, 'name' => 'A middle', 'created_at' => '2026-12-23 12:00:00'],
            ['id' => 'a-old', 'organization_id' => self::ORG_A, 'name' => 'A oldest', 'created_at' => '2026-12-22 12:00:00'],
            ['id' => 'b-new', 'organization_id' => self::ORG_B, 'name' => 'B newest', 'created_at' => '2026-12-25 12:00:00'],
        ]);
    }

    public function test_paginated_lists_are_tenant_scoped_and_have_stable_order(): void
    {
        $request = Request::create('/test');
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $repository = new ProjectRepository(new TenantContext($request));

        $pageOne = $repository->paginateList(2, 1);
        $pageTwo = $repository->paginateList(2, 2);

        $this->assertSame(3, $pageOne->total());
        $this->assertSame(2, $pageOne->perPage());
        $this->assertSame(['a-new', 'a-middle'], collect($pageOne->items())->pluck('id')->all());
        $this->assertSame(['a-old'], collect($pageTwo->items())->pluck('id')->all());
        $this->assertSame(2, $pageOne->lastPage());
    }

    public function test_paginated_lists_reject_oversized_pages(): void
    {
        $request = Request::create('/test');
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);
        $repository = new ProjectRepository(new TenantContext($request));

        $this->expectException(\InvalidArgumentException::class);
        $repository->paginateList(101, 1);
    }
}

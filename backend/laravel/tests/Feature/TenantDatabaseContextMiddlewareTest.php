<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Middleware\TenantDatabaseContext;
use App\Tenancy\DatabaseTenantContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class TenantDatabaseContextMiddlewareTest extends TestCase
{
    public function test_scheduler_context_runs_inside_a_transaction_and_returns_result(): void
    {
        $value = app(DatabaseTenantContext::class)->runForOrganization(
            '22222222-2222-4222-8222-222222222222',
            fn (): string => 'tenant-work-completed'
        );

        $this->assertSame('tenant-work-completed', $value);
        $this->assertSame(0, DB::connection()->transactionLevel());
    }

    public function test_scheduler_context_sets_postgresql_tenant_guc_transaction_locally(): void
    {
        if (DB::connection()->getDriverName() !== 'pgsql') {
            $this->markTestSkipped('Requires PostgreSQL to verify transaction-local tenant settings.');
        }

        $organizationId = '22222222-2222-4222-8222-222222222222';
        $inside = app(DatabaseTenantContext::class)->runForOrganization(
            $organizationId,
            fn () => DB::selectOne("select current_setting('app.current_organization_id', true) as organization_id")?->organization_id
        );

        $this->assertSame($organizationId, $inside);
        $outside = DB::selectOne("select current_setting('app.current_organization_id', true) as organization_id");
        $this->assertTrue(in_array($outside?->organization_id, [null, ''], true));
    }

    public function test_context_middleware_is_inert_while_feature_flag_is_disabled(): void
    {
        config()->set('app.tenant_rls_context_enabled', false);
        $request = Request::create('/api/website/v1/contacts', 'GET');
        $request->attributes->set('website_tenant', [
            'organization_id' => '22222222-2222-4222-8222-222222222222',
            'membership_id' => '33333333-3333-4333-8333-333333333333',
        ]);
        $called = false;

        $response = (new TenantDatabaseContext())->handle($request, function () use (&$called) {
            $called = true;

            return response()->json(['ok' => true]);
        });

        $this->assertTrue($called);
        $this->assertSame(200, $response->getStatusCode());
    }

    public function test_enabled_context_fails_closed_without_tenant_identity(): void
    {
        config()->set('app.tenant_rls_context_enabled', true);
        $request = Request::create('/api/website/v1/contacts', 'GET');
        $called = false;

        $response = (new TenantDatabaseContext())->handle($request, function () use (&$called) {
            $called = true;

            return response()->json(['ok' => true]);
        });

        $this->assertFalse($called);
        $this->assertSame(403, $response->getStatusCode());
    }

    public function test_enabled_context_rejects_non_postgresql_connections(): void
    {
        if (DB::connection()->getDriverName() === 'pgsql') {
            $this->markTestSkipped('This assertion is specific to non-PostgreSQL test connections.');
        }

        config()->set('app.tenant_rls_context_enabled', true);
        $request = Request::create('/api/website/v1/contacts', 'GET');
        $request->attributes->set('website_tenant', [
            'organization_id' => '22222222-2222-4222-8222-222222222222',
            'membership_id' => '33333333-3333-4333-8333-333333333333',
        ]);
        $called = false;

        $response = (new TenantDatabaseContext())->handle($request, function () use (&$called) {
            $called = true;

            return response()->json(['ok' => true]);
        });

        $this->assertFalse($called);
        $this->assertSame(503, $response->getStatusCode());
    }

    public function test_postgresql_setting_is_transaction_local_and_cleared_after_response(): void
    {
        if (DB::connection()->getDriverName() !== 'pgsql') {
            $this->markTestSkipped('Requires a PostgreSQL test database.');
        }

        config()->set('app.tenant_rls_context_enabled', true);
        $organizationId = '22222222-2222-4222-8222-222222222222';
        $membershipId = '33333333-3333-4333-8333-333333333333';
        $request = Request::create('/api/website/v1/contacts', 'GET');
        $request->attributes->set('website_tenant', [
            'organization_id' => $organizationId,
            'membership_id' => $membershipId,
        ]);

        // AuditMiddleware opens an outer transaction for website API mutations.
        // Confirm that the tenant GUC survives the inner savepoint until the outer transaction ends.
        DB::beginTransaction();
        $response = (new TenantDatabaseContext())->handle($request, function () {
            $inside = DB::selectOne(
                "select current_setting('app.current_organization_id', true) as organization_id, current_setting('app.current_membership_id', true) as membership_id"
            );

            return response()->json([
                'organization_id' => $inside?->organization_id,
                'membership_id' => $inside?->membership_id,
            ]);
        });

        $this->assertSame(200, $response->getStatusCode());
        $payload = json_decode((string) $response->getContent(), true);
        $this->assertSame($organizationId, $payload['organization_id']);
        $this->assertSame($membershipId, $payload['membership_id']);

        $insideOuterTransaction = DB::selectOne(
            "select current_setting('app.current_organization_id', true) as organization_id, current_setting('app.current_membership_id', true) as membership_id"
        );
        $this->assertSame($organizationId, $insideOuterTransaction?->organization_id);
        $this->assertSame($membershipId, $insideOuterTransaction?->membership_id);

        DB::rollBack();
        $outside = DB::selectOne(
            "select current_setting('app.current_organization_id', true) as organization_id, current_setting('app.current_membership_id', true) as membership_id"
        );
        $this->assertTrue(in_array($outside?->organization_id, [null, ''], true));
        $this->assertTrue(in_array($outside?->membership_id, [null, ''], true));
    }
}

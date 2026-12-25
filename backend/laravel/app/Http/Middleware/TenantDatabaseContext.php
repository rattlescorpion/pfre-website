<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

final class TenantDatabaseContext
{
    public function handle(Request $request, Closure $next): Response
    {
        if (!config('app.tenant_rls_context_enabled', false)) {
            return $next($request);
        }

        $tenant = $request->attributes->get('website_tenant');
        $organizationId = is_array($tenant) && is_string($tenant['organization_id'] ?? null)
            ? trim($tenant['organization_id'])
            : '';
        $membershipId = is_array($tenant) && is_string($tenant['membership_id'] ?? null)
            ? trim($tenant['membership_id'])
            : '';

        if ($organizationId === '' || $membershipId === '') {
            return new JsonResponse([
                'success' => false,
                'error' => 'TENANT_DATABASE_CONTEXT_REQUIRED',
            ], 403);
        }

        $connection = DB::connection();
        if ($connection->getDriverName() !== 'pgsql') {
            return new JsonResponse([
                'success' => false,
                'error' => 'TENANT_DATABASE_CONTEXT_UNAVAILABLE',
            ], 503);
        }

        // The third argument makes this setting transaction-local for Neon transaction pooling.
        // The outer transaction also contains nested controller transactions/savepoints.
        return $connection->transaction(function () use ($connection, $organizationId, $membershipId, $request, $next): Response {
            $connection->selectOne(
                "select set_config('app.current_organization_id', ?, true) as organization_id, set_config('app.current_membership_id', ?, true) as membership_id",
                [$organizationId, $membershipId]
            );

            return $next($request);
        });
    }
}

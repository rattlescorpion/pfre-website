<?php

declare(strict_types=1);

namespace App\Tenancy;

use Illuminate\Support\Facades\DB;
use LogicException;

/**
 * Establishes transaction-local PostgreSQL tenant identity for background work.
 * Must wrap every protected query in the callback; never use session-scoped SET
 * with Neon transaction pooling.
 */
final class DatabaseTenantContext
{
    public function runForOrganization(string $organizationId, callable $callback): mixed
    {
        if ($organizationId === '') {
            throw new LogicException('A non-empty organization id is required for background work.');
        }

        $connection = DB::connection();

        return $connection->transaction(function () use ($connection, $organizationId, $callback): mixed {
            if ($connection->getDriverName() === 'pgsql') {
                $connection->selectOne(
                    "select set_config('app.current_organization_id', ?, true) as organization_id",
                    [$organizationId]
                );
            }

            return $callback();
        });
    }
}

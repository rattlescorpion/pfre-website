<?php

declare(strict_types=1);

namespace Tests\Unit\Services\Shared;

use App\Services\Shared\CacheService;
use Illuminate\Support\Facades\Cache;
use InvalidArgumentException;
use Tests\TestCase;

final class CacheServiceTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['cache.default' => 'array']);
        Cache::flush();
    }

    public function test_tenant_values_are_isolated_by_organization(): void
    {
        $service = new CacheService();
        $firstCalls = 0;
        $secondCalls = 0;

        $first = $service->rememberForTenant('11111111-1111-4111-8111-111111111111', 'properties', 'list:1', 60, function () use (&$firstCalls) {
            $firstCalls++;

            return ['owner' => 'alpha'];
        });
        $second = $service->rememberForTenant('22222222-2222-4222-8222-222222222222', 'properties', 'list:1', 60, function () use (&$secondCalls) {
            $secondCalls++;

            return ['owner' => 'beta'];
        });

        $this->assertSame(['owner' => 'alpha'], $first);
        $this->assertSame(['owner' => 'beta'], $second);
        $this->assertSame(1, $firstCalls);
        $this->assertSame(1, $secondCalls);
    }

    public function test_tenant_group_invalidation_only_expires_that_tenants_group(): void
    {
        $service = new CacheService();
        $alphaCalls = 0;
        $betaCalls = 0;

        $alphaLoader = function () use (&$alphaCalls) {
            return ++$alphaCalls;
        };
        $betaLoader = function () use (&$betaCalls) {
            return ++$betaCalls;
        };

        $this->assertSame(1, $service->rememberForTenant('11111111-1111-4111-8111-111111111111', 'projects', 'index', 60, $alphaLoader));
        $this->assertSame(1, $service->rememberForTenant('22222222-2222-4222-8222-222222222222', 'projects', 'index', 60, $betaLoader));

        $service->invalidateTenantGroup('11111111-1111-4111-8111-111111111111', 'projects');

        $this->assertSame(2, $service->rememberForTenant('11111111-1111-4111-8111-111111111111', 'projects', 'index', 60, $alphaLoader));
        $this->assertSame(1, $service->rememberForTenant('22222222-2222-4222-8222-222222222222', 'projects', 'index', 60, $betaLoader));
    }

    public function test_tenant_cache_requires_an_organization_id(): void
    {
        $this->expectException(InvalidArgumentException::class);

        (new CacheService())->rememberForTenant('', 'contacts', 'index', 60, fn () => []);
    }

    public function test_tenant_cache_rejects_unsafe_group_names(): void
    {
        $this->expectException(InvalidArgumentException::class);

        (new CacheService())->invalidateTenantGroup('11111111-1111-4111-8111-111111111111', 'contacts:*');
    }
}

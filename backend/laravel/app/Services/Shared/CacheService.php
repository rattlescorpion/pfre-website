<?php

declare(strict_types=1);

namespace App\Services\Shared;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use InvalidArgumentException;

class CacheService
{
    private const MAX_TENANT_TTL_SECONDS = 900;

    /**
     * Stores a value in the cache for a specific amount of time.
     */
    public function remember(string $key, int $seconds, \Closure $callback): mixed
    {
        return Cache::remember($key, max(1, $seconds), $callback);
    }

    /**
     * Cache a tenant-owned value under an organization-specific, versioned key.
     *
     * The organization ID is mandatory and must be a UUID. Callers should pass
     * the ID from the authenticated TenantContext, never request input.
     */
    public function rememberForTenant(
        string $organizationId,
        string $group,
        string $key,
        int $seconds,
        \Closure $callback
    ): mixed {
        $this->assertTenantScope($organizationId, $group);

        $version = $this->tenantGroupVersion($organizationId, $group);
        $cacheKey = $this->tenantCacheKey($organizationId, $group, $key, $version);

        return Cache::remember($cacheKey, $this->boundedTenantTtl($seconds), $callback);
    }

    /**
     * Invalidate a tenant/group by advancing its generation counter.
     *
     * This avoids Redis-only cache tags and key enumeration. Old values expire
     * naturally within the bounded tenant TTL.
     */
    public function invalidateTenantGroup(string $organizationId, string $group): void
    {
        $this->assertTenantScope($organizationId, $group);

        $versionKey = $this->tenantVersionKey($organizationId, $group);
        Cache::add($versionKey, 1, now()->addYear());
        Cache::increment($versionKey);
    }

    public function forget(string $key): void
    {
        Cache::forget($key);
    }

    /**
     * Backward-compatible exact-key removal; this is not tag invalidation.
     */
    public function invalidateGroup(string $key): void
    {
        $this->forget($key);
    }

    private function tenantGroupVersion(string $organizationId, string $group): int
    {
        $versionKey = $this->tenantVersionKey($organizationId, $group);
        Cache::add($versionKey, 1, now()->addYear());

        return (int) Cache::get($versionKey, 1);
    }

    private function tenantCacheKey(string $organizationId, string $group, string $key, int $version): string
    {
        return implode(':', [
            'omni',
            'tenant',
            hash('sha256', $organizationId),
            $group,
            (string) $version,
            hash('sha256', $key),
        ]);
    }

    private function tenantVersionKey(string $organizationId, string $group): string
    {
        return implode(':', [
            'omni',
            'tenant',
            hash('sha256', $organizationId),
            $group,
            'generation',
        ]);
    }

    private function assertTenantScope(string $organizationId, string $group): void
    {
        if (! Str::isUuid($organizationId)) {
            throw new InvalidArgumentException('A valid tenant organization UUID is required for tenant cache operations.');
        }

        if (! preg_match('/^[a-zA-Z0-9_.-]{1,80}$/', $group)) {
            throw new InvalidArgumentException('The tenant cache group must be a simple identifier.');
        }
    }

    private function boundedTenantTtl(int $seconds): int
    {
        return max(1, min(self::MAX_TENANT_TTL_SECONDS, $seconds));
    }
}

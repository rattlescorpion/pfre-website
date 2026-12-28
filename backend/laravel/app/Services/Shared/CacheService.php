<?php

declare(strict_types=1);

namespace App\Services\Shared;

use Illuminate\Support\Facades\Cache;
use InvalidArgumentException;

class CacheService
{
    /**
     * Keep tenant read caches short-lived while write-path invalidation is
     * progressively wired into the domain services.
     */
    private const MAX_TENANT_TTL_SECONDS = 900;

    /**
     * Stores a value in the cache for a specific amount of time.
     */
    public function remember(string $key, int $seconds, \Closure $callback): mixed
    {
        return Cache::remember($key, $this->boundedTtl($seconds), $callback);
    }

    /**
     * Cache a tenant-owned value under an organization-specific, versioned key.
     *
     * The organization ID is mandatory: callers cannot accidentally share a
     * cache entry by omitting tenant identity. The caller must obtain it from
     * the authenticated TenantContext, never from untrusted request input.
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

        return Cache::remember($cacheKey, $this->boundedTtl($seconds), $callback);
    }

    /**
     * Invalidate every cached key in one tenant/group without Redis-only tags.
     *
     * A generation counter works with Redis, file and array stores. Existing
     * entries expire naturally; a write never needs to enumerate cache keys.
     */
    public function invalidateTenantGroup(string $organizationId, string $group): void
    {
        $this->assertTenantScope($organizationId, $group);

        $versionKey = $this->tenantVersionKey($organizationId, $group);
        Cache::add($versionKey, 1, now()->addYear());

        if (! Cache::increment($versionKey)) {
            // Defensive recovery for stores that return false on increment.
            Cache::forever($versionKey, 2);
        }
    }

    /**
     * Removes one exact cache key (legacy non-tenant API).
     */
    public function forget(string $key): void
    {
        Cache::forget($key);
    }

    /**
     * Backward-compatible exact-key removal. This is not tag invalidation.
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
        if (trim($organizationId) === '') {
            throw new InvalidArgumentException('A tenant organization ID is required for tenant cache operations.');
        }

        if (! preg_match('/^[a-zA-Z0-9_.-]{1,80}$/', $group)) {
            throw new InvalidArgumentException('The tenant cache group must be a simple identifier.');
        }
    }

    private function boundedTtl(int $seconds): int
    {
        return max(1, min(self::MAX_TENANT_TTL_SECONDS, $seconds));
    }
}

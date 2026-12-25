<?php

declare(strict_types=1);

namespace Tests\Feature;

use Tests\TestCase;

final class CacheHealthCheckTest extends TestCase
{
    public function test_cache_health_check_uses_a_temporary_probe_and_returns_only_status(): void
    {
        $response = $this->get('/healthz/cache');

        $response->assertOk()
            ->assertJsonPath('status', 'ok')
            ->assertJsonPath('cache', 'connected')
            ->assertJsonMissingPath('secret')
            ->assertJsonMissingPath('url');
    }
}

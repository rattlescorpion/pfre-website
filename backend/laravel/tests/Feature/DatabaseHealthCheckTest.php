<?php

declare(strict_types=1);

namespace Tests\\Feature;

use Illuminate\\Support\\Facades\\DB;
use Tests\\TestCase;

final class DatabaseHealthCheckTest extends TestCase
{
    public function test_database_health_endpoint_returns_connected_when_query_succeeds(): void
    {
        DB::shouldReceive('select')
            ->once()
            ->with('select 1')
            ->andReturn([(object) ['result' => 1]]);

        $this->getJson('/healthz/database')
            ->assertOk()
            ->assertExactJson(['status' => 'ok', 'database' => 'connected']);
    }

    public function test_database_health_endpoint_returns_generic_unavailable_response_on_failure(): void
    {
        DB::shouldReceive('select')
            ->once()
            ->with('select 1')
            ->andThrow(new \\RuntimeException('private connection detail'));

        $this->getJson('/healthz/database')
            ->assertStatus(503)
            ->assertExactJson(['status' => 'error', 'database' => 'unavailable']);
    }
}

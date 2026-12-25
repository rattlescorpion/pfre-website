<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Middleware\RequestContextMiddleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Monolog\Formatter\JsonFormatter;
use Symfony\Component\HttpFoundation\Response;
use Tests\TestCase;

final class RequestContextMiddlewareTest extends TestCase
{
    public function test_each_request_gets_a_correlation_id_and_structured_completion_log(): void
    {
        Log::spy();

        $request = Request::create('/healthz', 'GET');
        $middleware = new RequestContextMiddleware();

        $response = $middleware->handle($request, static fn () => new Response('ok', 200));

        $requestId = $response->headers->get('X-Request-ID');
        $this->assertIsString($requestId);
        $this->assertMatchesRegularExpression('/^[0-9a-f-]{36}$/i', $requestId);
        $this->assertSame($requestId, $request->attributes->get('request_id'));

        Log::shouldHaveReceived('log')->once()->withArgs(
            static fn ($level, $message, $context) =>
                $level === 'info'
                && $message === 'http.request.completed'
                && ($context['method'] ?? null) === 'GET'
                && ($context['status_code'] ?? null) === 200
                && ($context['request_id'] ?? null) === $requestId
                && isset($context['duration_ms'])
        );
    }

    public function test_stderr_logging_uses_json_formatter_by_default(): void
    {
        $this->assertSame(JsonFormatter::class, config('logging.channels.stderr.formatter'));
    }
}

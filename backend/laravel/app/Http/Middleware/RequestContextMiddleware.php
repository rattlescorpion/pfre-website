<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Psr\Log\LoggerInterface;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

final class RequestContextMiddleware
{
    public function __construct(private LoggerInterface $logger)
    {
    }

    public function handle(Request $request, Closure $next): Response
    {
        $requestId = (string) Str::uuid();
        $request->attributes->set('request_id', $requestId);
        Log::withContext(['request_id' => $requestId]);

        $startedAt = hrtime(true);
        $response = null;
        $exceptionType = null;

        try {
            $response = $next($request);
            $response->headers->set('X-Request-ID', $requestId);

            return $response;
        } catch (Throwable $exception) {
            $exceptionType = class_basename($exception);
            throw $exception;
        } finally {
            $route = $request->route();
            $context = [
                'request_id' => $requestId,
                'method' => $request->method(),
                'route' => is_object($route)
                    ? ($route->getName() ?: $route->uri())
                    : 'unmatched',
                'status_code' => $response?->getStatusCode() ?? ($exceptionType !== null ? 500 : 0),
                'duration_ms' => round((hrtime(true) - $startedAt) / 1_000_000, 2),
            ];

            if ($exceptionType !== null) {
                $context['exception_type'] = $exceptionType;
            }

            if ($exceptionType === null) {
                $this->logger->info('http.request.completed', $context);
            } else {
                $this->logger->warning('http.request.completed', $context);
            }
            Log::withoutContext();
        }
    }
}

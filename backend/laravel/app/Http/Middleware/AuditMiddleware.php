<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Services\Shared\AuditService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

final class AuditMiddleware
{
    public function __construct(private readonly AuditService $audit) {}

    public function handle(Request $request, Closure $next): Response
    {
        if (! in_array($request->method(), ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
            return $next($request);
        }

        // The canonical shared audit table belongs to the website-session tenant
        // contract. Do not send legacy Sanctum endpoints to the old audit_logs table.
        if (! $request->is('api/website/*')) {
            return $next($request);
        }

        // Business mutation and its audit record commit or roll back together.
        return DB::transaction(function () use ($request, $next): Response {
            $response = $next($request);

            if (is_array($request->attributes->get('website_tenant'))) {
                $this->audit->logWebsiteRequest($request, $response);
            }

            return $response;
        });
    }
}

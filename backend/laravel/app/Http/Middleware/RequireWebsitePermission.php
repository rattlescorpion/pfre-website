<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Auth\WebsiteTenantPrincipal;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RequireWebsitePermission
{
    public function handle(Request $request, Closure $next, string $permission): Response
    {
        $principal = $request->user();

        if (!$principal instanceof WebsiteTenantPrincipal) {
            return new JsonResponse([
                'success' => false,
                'error' => 'AUTHENTICATION_REQUIRED',
            ], 401);
        }

        if (!$principal->hasPermission($permission)) {
            if ($request->expectsJson() || $request->is('api/*')) {
                return new JsonResponse([
                    'success' => false,
                    'error' => 'PERMISSION_DENIED',
                ], 403);
            }

            abort(403, 'You do not have permission to access this PFRE workspace feature.');
        }

        return $next($request);
    }
}

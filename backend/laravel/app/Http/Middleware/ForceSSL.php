<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class ForceSSL
{
    public function handle(Request $request, Closure $next)
    {
        $forceHttps = filter_var(env('FORCE_HTTPS', false), FILTER_VALIDATE_BOOL);

        if (app()->environment('local') || $request->isSecure() || !$forceHttps) {
            return $next($request);
        }

        // Build the redirect host from trusted APP_URL configuration, never
        // from the client-controlled Host header.
        $configuredUrl = (string) config('app.url');
        $parts = parse_url($configuredUrl);
        $host = $parts['host'] ?? null;

        if (!$host || in_array(strtolower($host), ['localhost', '127.0.0.1', '::1'], true)) {
            return $next($request);
        }

        $port = isset($parts['port']) && (int) $parts['port'] !== 443
            ? ':' . (int) $parts['port']
            : '';

        $secureUrl = 'https://' . $host . $port . $request->getRequestUri();

        return redirect()->to($secureUrl, 301);
    }
}

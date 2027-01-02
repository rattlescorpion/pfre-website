<?php

namespace App\Services\Shared;

use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Request;

class SSLValidator
{
    /**
     * Perform request-local HTTPS checks only.
     *
     * Console commands have no inbound HTTP request, so they cannot be used
     * to assess the request's transport security. Certificate probing over a
     * socket using the incoming Host header is deliberately not performed:
     * it creates an SSRF surface and belongs in infrastructure monitoring.
     */
    public static function validate(): array
    {
        $issues = [];
        $warnings = [];

        // Render performs an internal readiness HEAD / directly against the
        // container (loopback), without the public TLS-terminating proxy.
        // Exempt only that loopback probe and the explicit /healthz endpoint.
        $isInternalHealthCheck = !app()->runningInConsole() && (
            request()->is('healthz')
            || (
                request()->isMethod('HEAD')
                && request()->is('/')
                && in_array(request()->ip(), ['127.0.0.1', '::1'], true)
            )
        );

        if (!app()->runningInConsole()
            && !$isInternalHealthCheck
            && !Request::secure()
            && app()->environment('production')) {
            $issues[] = 'The request is not using HTTPS.';
        }

        if ($issues !== []) {
            Log::warning('SSL/TLS Security Issues', ['issues' => $issues]);
        }

        return [
            'valid' => $issues === [],
            'issues' => $issues,
            'warnings' => $warnings,
        ];
    }

    public static function getSecurityScore(): int
    {
        $validation = self::validate();

        return max(
            0,
            100 - (count($validation['issues']) * 25) - (count($validation['warnings']) * 10)
        );
    }
}

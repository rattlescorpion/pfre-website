<?php

namespace App\Services\Shared;

use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Request;

class SSLValidator
{
    /**
     * Perform request-local HTTPS checks only.
     *
     * Certificate probing over a socket using the incoming Host header is
     * deliberately not performed here: it creates an SSRF surface and is
     * better handled by infrastructure-level certificate monitoring.
     */
    public static function validate(): array
    {
        $issues = [];
        $warnings = [];

        if (!Request::secure() && app()->environment('production')) {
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

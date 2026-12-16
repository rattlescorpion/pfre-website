<?php declare(strict_types=1);

namespace App\Services\Shared;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class QueryLogger
{
    public static function enable(): void
    {
        DB::listen(function ($query): void {
            // Never log bindings: they may contain personal data, credentials,
            // payment details, tokens or other confidential values.
            $sqlFingerprint = hash('sha256', $query->sql);
            $sql = strtolower($query->sql);

            if ($query->time > 100) {
                Log::warning('Slow Query Detected', [
                    'sql_fingerprint' => $sqlFingerprint,
                    'time_ms' => $query->time,
                    'connection' => $query->connectionName,
                ]);
            }

            if (preg_match('/\b(drop|truncate|alter\s+table|create\s+table)\b/i', $sql) === 1) {
                Log::info('DDL Query Executed', [
                    'sql_fingerprint' => $sqlFingerprint,
                    'time_ms' => $query->time,
                    'connection' => $query->connectionName,
                    'user_id' => auth()->id(),
                ]);
            }

            foreach (['union', 'information_schema', 'benchmark', 'sleep'] as $pattern) {
                if (str_contains($sql, $pattern)) {
                    Log::alert('Suspicious Query Pattern Detected', [
                        'sql_fingerprint' => $sqlFingerprint,
                        'pattern' => $pattern,
                        'user_id' => auth()->id(),
                    ]);
                    break;
                }
            }
        });
    }
}

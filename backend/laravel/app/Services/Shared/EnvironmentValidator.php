<?php declare(strict_types=1);

namespace App\Services\Shared;

use Illuminate\Support\Facades\Log;

class EnvironmentValidator
{
    public static function validate(): array
    {
        $issues = [];
        $warnings = [];

        if (empty(config('app.key')) || config('app.key') === 'base64:YourAppKeyHere') {
            $issues[] = 'APP_KEY is not set or uses a placeholder value';
        }

        // Validate the configured database driver, not an unrelated MySQL
        // connection. DATABASE_URL is also supported (for example Neon).
        $driver = (string) config('database.default');
        $connection = (array) config("database.connections.{$driver}", []);
        if (in_array($driver, ['mysql', 'pgsql'], true)
            && empty($connection['password'])
            && empty($connection['url'])) {
            $issues[] = "Database credentials are not configured for the {$driver} connection";
        }

        if (config('app.debug') && config('app.env') === 'production') {
            $issues[] = 'Debug mode is enabled in production';
        }

        if (!config('session.encrypt')) {
            $issues[] = 'Session encryption is disabled';
        }

        if (config('cors.allowed_origins') === ['*']) {
            $issues[] = 'CORS allows all origins - restrict allowed origins';
        }

        if (config('mail.mailers.smtp.encryption') === null
            && config('mail.default') === 'smtp') {
            $warnings[] = 'SMTP transport encryption is not configured';
        }

        // Spatie Laravel Backup nests password under backup.backup.password.
        // Read the package's actual config key; never inspect or log its value.
        if (!config('backup.backup.password')) {
            $warnings[] = 'Database backup archive encryption password is not set';
        }

        if ($issues !== []) {
            Log::warning('Environment Security Issues Detected', [
                'issues' => $issues,
                'environment' => config('app.env'),
                'timestamp' => now(),
            ]);
        }

        if ($warnings !== []) {
            Log::info('Environment Security Warnings Detected', [
                'warnings' => $warnings,
                'environment' => config('app.env'),
                'timestamp' => now(),
            ]);
        }

        return [
            'valid' => $issues === [],
            'issues' => $issues,
            'warnings' => $warnings,
        ];
    }

    public static function checkFilePermissions(): array
    {
        $warnings = [];

        // The application root and storage directory are not web roots.
        // Readability by the PHP process is required; deployment permissions
        // must be checked by the host's filesystem/security tooling.
        $privateStorage = storage_path('app/private');
        if (is_dir($privateStorage) && is_link($privateStorage)) {
            $warnings[] = 'Private storage path must not be a symlink to a public location';
        }

        if ($warnings !== []) {
            Log::warning('File Permission Issues Detected', [
                'warnings' => $warnings,
                'timestamp' => now(),
            ]);
        }

        return [
            'valid' => true,
            'issues' => [],
            'warnings' => $warnings,
        ];
    }
}

<?php

declare(strict_types=1);

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

final class SafeBackupCommand extends Command
{
    protected $signature = 'pfre:backup:safe {operation=run : run, clean or monitor}';

    protected $description = 'Run encrypted backups or retention cleanup only when durable remote storage is configured.';

    public function handle(): int
    {
        $operation = (string) $this->argument('operation');
        if (!in_array($operation, ['run', 'clean', 'monitor'], true)) {
            $this->error('Operation must be run, clean or monitor.');
            return self::INVALID;
        }

        $required = [
            'backup_password' => (string) config('backup.backup.password', ''),
            'aws_access_key_id' => (string) config('filesystems.disks.s3.key', ''),
            'aws_secret_access_key' => (string) config('filesystems.disks.s3.secret', ''),
            'aws_region' => (string) config('filesystems.disks.s3.region', ''),
            'aws_bucket' => (string) config('filesystems.disks.s3.bucket', ''),
        ];
        $missing = array_keys(array_filter($required, static fn (string $value): bool => trim($value) === ''));
        $disks = config('backup.backup.destination.disks', []);

        if ($missing !== [] || !is_array($disks) || !in_array('s3', $disks, true) || in_array('local', $disks, true)) {
            $this->error('Backup operation blocked: encrypted remote S3 storage is not fully configured. No backup or cleanup was run.');
            return self::FAILURE;
        }

        if ($operation === 'run') {
            $directHost = trim((string) config('database.connections.pgsql.direct_host', ''));

            if ($directHost === '' || str_contains(strtolower($directHost), '-pooler')) {
                $this->error('Backup operation blocked: a direct Neon database endpoint is required for pg_dump. No backup was run.');
                return self::FAILURE;
            }

            config(['database.connections.pgsql.host' => $directHost]);
            DB::purge('pgsql');
        }

        $command = match ($operation) { 'run' => 'backup:run', 'clean' => 'backup:clean', 'monitor' => 'backup:monitor' };
        $exitCode = Artisan::call($command);
        $output = trim(Artisan::output());
        if ($output !== '') $this->line($output);

        if ($exitCode !== 0) {
            $this->error('Backup operation failed. Check protected application logs and the backup notification channel.');
            return $exitCode;
        }

        $this->info(match ($operation) { 'run' => 'Encrypted remote backup completed.', 'clean' => 'Remote backup retention cleanup completed.', 'monitor' => 'Remote backup health check completed.' });
        return self::SUCCESS;
    }
}

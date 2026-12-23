<?php

declare(strict_types=1);

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Artisan;

final class SafeBackupCommand extends Command
{
    protected $signature = 'pfre:backup:safe {operation=run : run or clean}';

    protected $description = 'Run encrypted backups or retention cleanup only when durable remote storage is configured.';

    public function handle(): int
    {
        $operation = (string) $this->argument('operation');
        if (!in_array($operation, ['run', 'clean'], true)) {
            $this->error('Operation must be run or clean.');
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

        $command = $operation === 'run' ? 'backup:run' : 'backup:clean';
        $exitCode = Artisan::call($command);
        $output = trim(Artisan::output());
        if ($output !== '') $this->line($output);

        if ($exitCode !== 0) {
            $this->error('Backup operation failed. Check protected application logs and the backup notification channel.');
            return $exitCode;
        }

        $this->info($operation === 'run' ? 'Encrypted remote backup completed.' : 'Remote backup retention cleanup completed.');
        return self::SUCCESS;
    }
}

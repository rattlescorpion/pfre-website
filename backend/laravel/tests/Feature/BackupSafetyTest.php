<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Support\Facades\Artisan;
use Spatie\Backup\Notifications\Notifications\BackupHasFailedNotification;
use Tests\TestCase;

final class BackupSafetyTest extends TestCase
{
    public function test_backup_and_cleanup_fail_closed_without_encrypted_remote_storage_credentials(): void
    {
        config([
            'backup.backup.password' => '',
            'backup.backup.destination.disks' => ['s3'],
            'filesystems.disks.s3.key' => '',
            'filesystems.disks.s3.secret' => '',
            'filesystems.disks.s3.region' => '',
            'filesystems.disks.s3.bucket' => '',
        ]);

        $this->artisan('pfre:backup:safe run')
            ->expectsOutput('Backup operation blocked: encrypted remote S3 storage is not fully configured. No backup or cleanup was run.')
            ->assertExitCode(1);

        $this->artisan('pfre:backup:safe clean')
            ->expectsOutput('Backup operation blocked: encrypted remote S3 storage is not fully configured. No backup or cleanup was run.')
            ->assertExitCode(1);

        $this->artisan('pfre:backup:safe monitor')
            ->expectsOutput('Backup operation blocked: encrypted remote S3 storage is not fully configured. No backup or cleanup was run.')
            ->assertExitCode(1);
    }

    public function test_backup_run_fails_closed_without_a_direct_neon_endpoint(): void
    {
        config([
            'backup.backup.password' => 'test-password',
            'backup.backup.destination.disks' => ['s3'],
            'filesystems.disks.s3.key' => 'test-key',
            'filesystems.disks.s3.secret' => 'test-secret',
            'filesystems.disks.s3.region' => 'us-east-2',
            'filesystems.disks.s3.bucket' => 'test-bucket',
            'database.connections.pgsql.direct_host' => 'ep-example-pooler.c-1.aws.neon.tech',
        ]);

        $this->artisan('pfre:backup:safe run')
            ->expectsOutput('Backup operation blocked: a direct Neon database endpoint is required for pg_dump. No backup was run.')
            ->assertExitCode(1);
    }

    public function test_backup_failure_event_is_not_misconfigured_as_success(): void
    {
        $notifications = config('backup.notifications.notifications');
        $this->assertSame(['mail'], $notifications[BackupHasFailedNotification::class] ?? null);
        $this->assertSame(['s3'], config('backup.backup.destination.disks'));
        $this->assertSame(['s3'], config('backup.monitor_backups.0.disks'));
        $this->assertNotContains(storage_path('app'), config('backup.backup.source.files.exclude'));
        $this->assertContains(storage_path('app/backup-temp'), config('backup.backup.source.files.exclude'));
    }

    public function test_backup_archive_excludes_runtime_secrets_but_preserves_private_user_documents(): void
    {
        $excluded = config('backup.backup.source.files.exclude');

        foreach ([
            base_path('.env'),
            base_path('vendor'),
            base_path('node_modules'),
            base_path('.git'),
            base_path('storage/logs'),
            base_path('storage/framework/cache'),
            base_path('storage/framework/sessions'),
            base_path('storage/framework/views'),
        ] as $sensitivePath) {
            $this->assertContains($sensitivePath, $excluded);
        }

        $this->assertNotContains(storage_path('app'), $excluded);
        $this->assertNotContains(storage_path('app/private'), $excluded);
        $this->assertSame(['pgsql'], config('backup.backup.source.databases'));
    }

    public function test_backup_schedule_is_disabled_until_explicitly_enabled(): void
    {
        $schedule = new \Illuminate\Console\Scheduling\Schedule(config('app.timezone'));
        $kernel = app(\App\Console\Kernel::class);
        $method = new \ReflectionMethod($kernel, 'schedule');
        $method->setAccessible(true);
        $method->invoke($kernel, $schedule);

        $backupEvents = array_values(array_filter(
            $schedule->events(),
            static fn ($event): bool => str_contains((string) $event->command, 'pfre:backup:safe')
        ));
        $this->assertCount(3, $backupEvents);

        config(['backup.scheduler_enabled' => false]);
        foreach ($backupEvents as $event) {
            $this->assertFalse($event->filtersPass(app()));
        }

        config(['backup.scheduler_enabled' => true]);
        foreach ($backupEvents as $event) {
            $this->assertTrue($event->filtersPass(app()));
        }
    }
}

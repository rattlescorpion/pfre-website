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

    public function test_backup_failure_event_is_not_misconfigured_as_success(): void
    {
        $notifications = config('backup.notifications.notifications');
        $this->assertSame(['mail'], $notifications[BackupHasFailedNotification::class] ?? null);
        $this->assertSame(['s3'], config('backup.backup.destination.disks'));
        $this->assertSame(['s3'], config('backup.monitor_backups.0.disks'));
        $this->assertNotContains(storage_path('app'), config('backup.backup.source.files.exclude'));
        $this->assertContains(storage_path('app/backup-temp'), config('backup.backup.source.files.exclude'));
    }

    public function test_backup_schedule_is_disabled_until_explicitly_enabled(): void
    {
        config(['backup.scheduler_enabled' => false]);
        Artisan::call('schedule:list');
        $disabledOutput = Artisan::output();
        $this->assertStringNotContainsString('pfre:backup:safe run', $disabledOutput);
        $this->assertStringNotContainsString('pfre:backup:safe clean', $disabledOutput);
        $this->assertStringNotContainsString('pfre:backup:safe monitor', $disabledOutput);

        config(['backup.scheduler_enabled' => true]);
        Artisan::call('schedule:list');
        $enabledOutput = Artisan::output();
        $this->assertStringContainsString('pfre:backup:safe run', $enabledOutput);
        $this->assertStringContainsString('pfre:backup:safe clean', $enabledOutput);
        $this->assertStringContainsString('pfre:backup:safe monitor', $enabledOutput);
    }
}

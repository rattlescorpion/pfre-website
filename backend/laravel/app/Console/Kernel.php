<?php

namespace App\Console;

use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Console\Kernel as ConsoleKernel;

class Kernel extends ConsoleKernel
{
    /**
     * Schedule only commands that are implemented and registered.
     *
     * The former 141-entry schedule referenced commands that do not exist
     * in app/Console/Commands. Those entries are documented as roadmap work,
     * not executable schedules.
     */
    protected function schedule(Schedule $schedule): void
    {
        $schedule->command('pfre:crm:dispatch-due-followups --limit=500')
            ->everyMinute()
            ->timezone('Asia/Kolkata')
            ->withoutOverlapping();

        $schedule->command('pfre:crm:leave-license-expiry-reminders --limit=500')
            ->dailyAt('09:10')
            ->timezone('Asia/Kolkata')
            ->withoutOverlapping();

        // Backup operations remain dormant until remote storage and the
        // durable runner are verified. This env flag defaults to false.
        $schedule->command('pfre:backup:safe run')
            ->dailyAt('01:00')
            ->timezone('Asia/Kolkata')
            ->withoutOverlapping()
            ->when(static fn (): bool => (bool) config('backup.scheduler_enabled', false));

        $schedule->command('pfre:backup:safe clean')
            ->dailyAt('01:30')
            ->timezone('Asia/Kolkata')
            ->withoutOverlapping()
            ->when(static fn (): bool => (bool) config('backup.scheduler_enabled', false));

        $schedule->command('pfre:backup:safe monitor')
            ->dailyAt('10:00')
            ->timezone('Asia/Kolkata')
            ->withoutOverlapping()
            ->when(static fn (): bool => (bool) config('backup.scheduler_enabled', false));
    }

    protected function commands(): void
    {
        $this->load(__DIR__ . '/Commands');
        require base_path('routes/console.php');
    }
}

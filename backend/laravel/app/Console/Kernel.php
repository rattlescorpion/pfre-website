<?php

namespace App\\Console;

use Illuminate\\Console\\Scheduling\\Schedule;
use Illuminate\\Foundation\\Console\\Kernel as ConsoleKernel;

class Kernel extends ConsoleKernel
{
    /**
     * Schedule only commands that are implemented and registered.
     *
     * The former 141-entry schedule referenced commands that do not exist
     * in app/Console/Commands. Those entries are retained as roadmap items in
     * docs/operations/SCHEDULER_COMMAND_AUDIT.md, not executable schedules.
     */
    protected function schedule(Schedule $schedule): void
    {
        // Tenant-scoped, in-app CRM follow-up reminders.
        $schedule->command('pfre:crm:dispatch-due-followups --limit=500')
            ->everyMinute()
            ->timezone('Asia/Kolkata')
            ->withoutOverlapping();

        // Tenant-scoped, in-app Leave & Licence expiry reminders.
        $schedule->command('pfre:crm:leave-license-expiry-reminders --limit=500')
            ->dailyAt('09:10')
            ->timezone('Asia/Kolkata')
            ->withoutOverlapping();

        // Backups remain dormant until S3 credentials, direct DB access,
        // and a durable scheduler runner have all been verified.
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

    /**
     * Register application console commands.
     */
    protected function commands(): void
    {
        $this->load(__DIR__ . '/Commands');

        require base_path('routes/console.php');
    }
}

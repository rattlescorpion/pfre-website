<?php

declare(strict_types=1);

namespace App\\Console\\Commands;

use App\\Services\\Crm\\CrmNotificationInbox;
use Illuminate\\Console\\Command;

final class DispatchLeaveLicenseExpiryReminders extends Command
{
    protected $signature = 'pfre:crm:leave-license-expiry-reminders {--limit=500 : Maximum number of agreements to inspect}';

    protected $description = 'Create tenant-scoped in-app notifications for upcoming Leave and Licence expiries';

    public function handle(CrmNotificationInbox $inbox): int
    {
        $limit = (int) $this->option('limit');
        if ($limit < 1 || $limit > 2000) {
            $this->error('The limit must be between 1 and 2000.');
            return self::INVALID;
        }

        $stats = $inbox->dispatchLeaveLicenseExpiryReminders($limit);

        $this->info(sprintf(
            'Leave & Licence agreements scanned: %d; notifications created: %d; duplicate reminders skipped: %d.',
            $stats['scanned'],
            $stats['created'],
            $stats['skipped']
        ));

        return self::SUCCESS;
    }
}

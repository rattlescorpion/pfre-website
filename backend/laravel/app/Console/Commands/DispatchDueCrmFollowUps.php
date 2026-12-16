<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Services\Crm\CrmNotificationInbox;
use Illuminate\Console\Command;

final class DispatchDueCrmFollowUps extends Command
{
    protected $signature = 'pfre:crm:dispatch-due-followups {--limit=500 : Maximum number of due leads to inspect}';

    protected $description = 'Create tenant-scoped in-app notifications for due CRM lead follow-ups';

    public function handle(CrmNotificationInbox $inbox): int
    {
        $limit = (int) $this->option('limit');
        if ($limit < 1 || $limit > 2000) {
            $this->error('The limit must be between 1 and 2000.');
            return self::INVALID;
        }

        $stats = $inbox->dispatchDueFollowUps($limit);

        $this->info(sprintf(
            'CRM follow-ups scanned: %d; notifications created: %d; skipped: %d.',
            $stats['scanned'],
            $stats['created'],
            $stats['skipped']
        ));

        return self::SUCCESS;
    }
}

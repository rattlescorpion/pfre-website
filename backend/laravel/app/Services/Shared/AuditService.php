<?php declare(strict_types=1);

namespace App\Services\Shared;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Request;
use JsonException;

class AuditService
{
    /**
     * Write an audit event using the audit_logs schema.
     *
     * Non-numeric entity IDs (for example, request correlation IDs) are stored
     * as null because auditable_id is a nullable numeric foreign identifier.
     */
    public function log(
        string $action,
        string $entityType,
        $entityId,
        array $oldValues = [],
        array $newValues = [],
        ?int $userId = null
    ): void {
        $actualId = is_array($entityId) ? ($entityId['id'] ?? null) : $entityId;
        $actualId = is_numeric($actualId) ? (int) $actualId : null;

        DB::table('audit_logs')->insert([
            'user_id' => $userId,
            'event' => $action,
            'auditable_type' => $entityType,
            'auditable_id' => $actualId,
            'old_values' => $oldValues === [] ? null : json_encode($oldValues, JSON_THROW_ON_ERROR),
            'new_values' => $newValues === [] ? null : json_encode($newValues, JSON_THROW_ON_ERROR),
            'ip_address' => Request::ip(),
            'user_agent' => Request::userAgent(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}

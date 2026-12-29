<?php

declare(strict_types=1);

namespace App\Services\Crm;

use App\Services\Shared\CacheService;
use App\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

final class CrmLeadWriteService
{
    public function __construct(private CacheService $cache)
    {
    }

    public function create(
        TenantContext $tenant,
        array $data,
        ?string $actorId = null,
        ?string $actorEmail = null
    ): object {
        $organizationId = $tenant->organizationId();
        $id = (string) Str::uuid();
        $now = now();

        $lead = DB::transaction(function () use ($organizationId, $data, $actorId, $actorEmail, $id, $now): object {
            $followUp = $this->followUpValues($data);

            DB::table('pfre_crm_leads')->insert([
                'id' => $id,
                'organization_id' => $organizationId,
                'name' => trim((string) $data['name']),
                'phone' => trim((string) $data['phone']),
                'email' => $data['email'] ?? null,
                'intent' => $data['intent'] ?? 'buy',
                'locality' => $data['locality'] ?? null,
                'budget' => $data['budget'] ?? null,
                'stage' => $data['stage'] ?? 'new',
                'source' => ($data['source'] ?? null) ?: 'manual',
                'follow_up_at' => $followUp['follow_up_at'],
                'follow_up_at_time' => $followUp['follow_up_at_time'],
                'notes' => $data['notes'] ?? null,
                'created_by' => $actorId,
                'updated_by' => $actorId,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $this->recordActivity($organizationId, $id, 'created', 'Lead created', $actorEmail);

            return $this->activeLead($organizationId, $id)
                ?? throw new RuntimeException('Created CRM lead could not be reloaded.');
        });

        DB::afterCommit(fn () => $this->cache->invalidateTenantGroup($organizationId, 'crm_leads'));

        return $lead;
    }

    public function update(
        TenantContext $tenant,
        string $leadId,
        array $data,
        ?string $actorId = null,
        ?string $actorEmail = null
    ): ?object {
        if ($data === []) {
            return null;
        }

        $organizationId = $tenant->organizationId();

        $lead = DB::transaction(function () use ($organizationId, $leadId, $data, $actorId, $actorEmail): ?object {
            $query = DB::table('pfre_crm_leads')
                ->where('organization_id', $organizationId)
                ->where('id', $leadId)
                ->whereNull('deleted_at');
            $current = $query->lockForUpdate()->first();

            if ($current === null) {
                return null;
            }

            $changes = $data;
            if (isset($changes['name'])) {
                $changes['name'] = trim($changes['name']);
            }
            if (isset($changes['phone'])) {
                $changes['phone'] = trim($changes['phone']);
            }
            if (array_key_exists('follow_up_at_time', $data)) {
                $followUp = $this->followUpValues($data);
                $changes = array_merge($changes, $followUp);
            } elseif (array_key_exists('follow_up_at', $data)) {
                $changes['follow_up_at_time'] = null;
            }

            $changes['updated_by'] = $actorId;
            $changes['updated_at'] = now();
            $query->update($changes);

            $description = isset($data['stage']) && $data['stage'] !== $current->stage
                ? 'Lead stage changed from '.$current->stage.' to '.$data['stage']
                : 'Lead details updated';

            $this->recordActivity($organizationId, $leadId, 'updated', $description, $actorEmail);

            return $this->activeLead($organizationId, $leadId);
        });

        if ($lead !== null) {
            DB::afterCommit(fn () => $this->cache->invalidateTenantGroup($organizationId, 'crm_leads'));
        }

        return $lead;
    }

    public function archive(
        TenantContext $tenant,
        string $leadId,
        ?string $actorId = null,
        ?string $actorEmail = null
    ): bool {
        $organizationId = $tenant->organizationId();

        $archived = DB::transaction(function () use ($organizationId, $leadId, $actorId, $actorEmail): bool {
            $query = DB::table('pfre_crm_leads')
                ->where('organization_id', $organizationId)
                ->where('id', $leadId)
                ->whereNull('deleted_at');

            if (!$query->lockForUpdate()->exists()) {
                return false;
            }

            $now = now();
            $query->update([
                'deleted_at' => $now,
                'updated_at' => $now,
                'updated_by' => $actorId,
            ]);

            $this->recordActivity($organizationId, $leadId, 'deleted', 'Lead archived', $actorEmail);

            return true;
        });

        if ($archived) {
            DB::afterCommit(fn () => $this->cache->invalidateTenantGroup($organizationId, 'crm_leads'));
        }

        return $archived;
    }

    private function followUpValues(array $data): array
    {
        if (array_key_exists('follow_up_at_time', $data)) {
            if ($data['follow_up_at_time'] === null) {
                return ['follow_up_at' => null, 'follow_up_at_time' => null];
            }

            $instant = Carbon::parse($data['follow_up_at_time']);

            return [
                'follow_up_at' => $instant->copy()->timezone('Asia/Kolkata')->toDateString(),
                'follow_up_at_time' => $instant->copy()->utc(),
            ];
        }

        return [
            'follow_up_at' => $data['follow_up_at'] ?? null,
            'follow_up_at_time' => null,
        ];
    }

    private function activeLead(string $organizationId, string $leadId): ?object
    {
        return DB::table('pfre_crm_leads')
            ->select([
                'id', 'name', 'phone', 'email', 'intent', 'locality', 'budget',
                'stage', 'source', 'follow_up_at', 'follow_up_at_time', 'notes',
                'assigned_team_member_id', 'created_by', 'updated_by', 'created_at', 'updated_at',
                DB::raw("legacy_payload->'shareable_listing'->>'text' AS shareable_listing_text"),
            ])
            ->where('organization_id', $organizationId)
            ->where('id', $leadId)
            ->whereNull('deleted_at')
            ->first();
    }

    private function recordActivity(
        string $organizationId,
        string $leadId,
        string $eventType,
        string $description,
        ?string $actorEmail
    ): void {
        DB::table('pfre_crm_lead_activity')->insert([
            'organization_id' => $organizationId,
            'lead_id' => $leadId,
            'event_type' => $eventType,
            'description' => $description,
            'actor_email' => $actorEmail,
        ]);
    }
}

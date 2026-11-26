<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class CrmLeadController extends BaseApiController
{
    public function store(Request $request, TenantContext $tenant): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'phone' => ['required', 'string', 'max:40'],
            'email' => ['sometimes', 'nullable', 'email', 'max:254'],
            'intent' => ['sometimes', 'string', 'in:buy,rent,commercial,lease,legal,other'],
            'locality' => ['sometimes', 'nullable', 'string', 'max:160'],
            'budget' => ['sometimes', 'nullable', 'string', 'max:120'],
            'stage' => ['sometimes', 'string', 'in:new,contacted,visit_scheduled,negotiation,closed,lost'],
            'source' => ['sometimes', 'string', 'max:80'],
            'follow_up_at' => ['sometimes', 'nullable', 'date'],\n            'follow_up_at_time' => ['sometimes', 'nullable', 'date'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);

        $context = $request->attributes->get('website_tenant', []);
        $actorId = is_array($context) && !empty($context['user_id']) ? (string) $context['user_id'] : null;
        $actorEmail = is_array($context) && !empty($context['email']) ? (string) $context['email'] : null;
        $id = (string) Str::uuid();
        $now = now();

        $lead = DB::transaction(function () use ($data, $tenant, $actorId, $actorEmail, $id, $now) {
            DB::table('pfre_crm_leads')->insert([
                'id' => $id,
                'organization_id' => $tenant->organizationId(),
                'name' => trim($data['name']),
                'phone' => trim($data['phone']),
                'email' => $data['email'] ?? null,
                'intent' => $data['intent'] ?? 'buy',
                'locality' => $data['locality'] ?? null,
                'budget' => $data['budget'] ?? null,
                'stage' => $data['stage'] ?? 'new',
                'source' => $data['source'] ?? 'manual',
                'follow_up_at' => isset($data['follow_up_at_time']) && $data['follow_up_at_time'] !== null\n                    ? Carbon::parse($data['follow_up_at_time'])->timezone('Asia/Kolkata')->toDateString()\n                    : ($data['follow_up_at'] ?? null),\n                'follow_up_at_time' => isset($data['follow_up_at_time']) && $data['follow_up_at_time'] !== null\n                    ? Carbon::parse($data['follow_up_at_time'])->utc()\n                    : null,
                'notes' => $data['notes'] ?? null,
                'created_by' => $actorId,
                'updated_by' => $actorId,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $this->recordActivity($tenant->organizationId(), $id, 'created', 'Lead created', $actorEmail);
            return $this->activeLead($tenant->organizationId(), $id);
        });

        return $this->sendResponse($lead, 'Lead created.', 201);
    }

    public function update(Request $request, string $leadId, TenantContext $tenant): JsonResponse
    {
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:180'],
            'phone' => ['sometimes', 'required', 'string', 'max:40'],
            'email' => ['sometimes', 'nullable', 'email', 'max:254'],
            'intent' => ['sometimes', 'string', 'in:buy,rent,commercial,lease,legal,other'],
            'locality' => ['sometimes', 'nullable', 'string', 'max:160'],
            'budget' => ['sometimes', 'nullable', 'string', 'max:120'],
            'stage' => ['sometimes', 'string', 'in:new,contacted,visit_scheduled,negotiation,closed,lost'],
            'source' => ['sometimes', 'string', 'max:80'],
            'follow_up_at' => ['sometimes', 'nullable', 'date'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);

        if ($data === []) {
            return $this->sendError('At least one editable field must be supplied.', [], 422);
        }

        $context = $request->attributes->get('website_tenant', []);
        $actorId = is_array($context) && !empty($context['user_id']) ? (string) $context['user_id'] : null;
        $actorEmail = is_array($context) && !empty($context['email']) ? (string) $context['email'] : null;
        $organizationId = $tenant->organizationId();

        $lead = DB::transaction(function () use ($data, $leadId, $actorId, $actorEmail, $organizationId) {
            $query = DB::table('pfre_crm_leads')
                ->where('organization_id', $organizationId)
                ->where('id', $leadId)
                ->whereNull('deleted_at');
            $current = $query->first();

            if ($current === null) {
                return null;
            }

            $changes = $data;
            if (isset($changes['name'])) $changes['name'] = trim($changes['name']);
            if (isset($changes['phone'])) $changes['phone'] = trim($changes['phone']);
            if (array_key_exists('follow_up_at_time', $data)) {\n                $changes['follow_up_at'] = $data['follow_up_at_time'] !== null\n                    ? Carbon::parse($data['follow_up_at_time'])->timezone('Asia/Kolkata')->toDateString()\n                    : null;\n                $changes['follow_up_at_time'] = $data['follow_up_at_time'] !== null\n                    ? Carbon::parse($data['follow_up_at_time'])->utc()\n                    : null;\n            }\n            unset($changes['follow_up_at_time']);\n            if (array_key_exists('follow_up_at_time', $data)) {
                $changes['follow_up_at'] = $data['follow_up_at_time'] !== null
                    ? Carbon::parse($data['follow_up_at_time'])->timezone('Asia/Kolkata')->toDateString()
                    : null;
                $changes['follow_up_at_time'] = $data['follow_up_at_time'] !== null
                    ? Carbon::parse($data['follow_up_at_time'])->utc()
                    : null;
            }
            unset($changes['follow_up_at_time']);
            $changes['updated_by'] = $actorId;
            $changes['updated_at'] = now();
            $query->update($changes);

            $description = isset($data['stage']) && $data['stage'] !== $current->stage
                ? 'Lead stage changed from '.$current->stage.' to '.$data['stage']
                : 'Lead details updated';
            $this->recordActivity($organizationId, $leadId, 'updated', $description, $actorEmail);

            return $this->activeLead($organizationId, $leadId);
        });

        return $lead === null
            ? $this->sendError('Lead not found.', [], 404)
            : $this->sendResponse($lead, 'Lead updated.');
    }

    public function destroy(Request $request, string $leadId, TenantContext $tenant): JsonResponse
    {
        $context = $request->attributes->get('website_tenant', []);
        $actorId = is_array($context) && !empty($context['user_id']) ? (string) $context['user_id'] : null;
        $actorEmail = is_array($context) && !empty($context['email']) ? (string) $context['email'] : null;
        $organizationId = $tenant->organizationId();

        $deleted = DB::transaction(function () use ($leadId, $actorId, $actorEmail, $organizationId) {
            $query = DB::table('pfre_crm_leads')
                ->where('organization_id', $organizationId)
                ->where('id', $leadId)
                ->whereNull('deleted_at');

            if (!$query->exists()) return false;

            $now = now();
            $query->update([
                'deleted_at' => $now,
                'updated_at' => $now,
                'updated_by' => $actorId,
            ]);
            $this->recordActivity($organizationId, $leadId, 'deleted', 'Lead archived', $actorEmail);
            return true;
        });

        return $deleted
            ? $this->sendResponse(['id' => $leadId, 'deleted' => true], 'Lead archived.')
            : $this->sendError('Lead not found.', [], 404);
    }

    private function activeLead(string $organizationId, string $leadId): ?object
    {
        return DB::table('pfre_crm_leads')
            ->select([
                'id', 'name', 'phone', 'email', 'intent', 'locality', 'budget',
                'stage', 'source', 'follow_up_at', 'follow_up_at_time', 'notes', 'assigned_team_member_id',
                'created_by', 'updated_by', 'created_at', 'updated_at',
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

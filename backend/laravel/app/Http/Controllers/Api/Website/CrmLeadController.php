<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Services\Crm\CrmLeadWriteService;
use App\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CrmLeadController extends BaseApiController
{
    public function __construct(private CrmLeadWriteService $leads)
    {
    }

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
            'follow_up_at' => ['sometimes', 'nullable', 'date'],
            'follow_up_at_time' => ['sometimes', 'nullable', 'date'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);

        [$actorId, $actorEmail] = $this->actor($request);
        $lead = $this->leads->create($tenant, $data, $actorId, $actorEmail);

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
            'follow_up_at_time' => ['sometimes', 'nullable', 'date'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);

        if ($data === []) {
            return $this->sendError('At least one editable field must be supplied.', [], 422);
        }

        [$actorId, $actorEmail] = $this->actor($request);
        $lead = $this->leads->update($tenant, $leadId, $data, $actorId, $actorEmail);

        return $lead === null
            ? $this->sendError('Lead not found.', [], 404)
            : $this->sendResponse($lead, 'Lead updated.');
    }

    public function destroy(Request $request, string $leadId, TenantContext $tenant): JsonResponse
    {
        [$actorId, $actorEmail] = $this->actor($request);
        $deleted = $this->leads->archive($tenant, $leadId, $actorId, $actorEmail);

        return $deleted
            ? $this->sendResponse(['id' => $leadId, 'deleted' => true], 'Lead archived.')
            : $this->sendError('Lead not found.', [], 404);
    }

    /** @return array{0: ?string, 1: ?string} */
    private function actor(Request $request): array
    {
        $context = $request->attributes->get('website_tenant', []);

        return [
            is_array($context) && !empty($context['user_id']) ? (string) $context['user_id'] : null,
            is_array($context) && !empty($context['email']) ? (string) $context['email'] : null,
        ];
    }
}

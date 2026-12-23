<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Services\Contacts\ContactWriteService;
use App\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ContactController extends BaseApiController
{
    public function store(Request $request, TenantContext $tenant, ContactWriteService $contacts): JsonResponse
    {
        $data = $request->validate([
            'prefix' => ['sometimes', 'nullable', 'string', 'max:40'],
            'first_name' => ['required', 'string', 'max:180'],
            'middle_name' => ['sometimes', 'nullable', 'string', 'max:180'],
            'last_name' => ['sometimes', 'nullable', 'string', 'max:180'],
            'display_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'nickname' => ['sometimes', 'nullable', 'string', 'max:120'],
            'company' => ['sometimes', 'nullable', 'string', 'max:255'],
            'primary_phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'wa_phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'email' => ['sometimes', 'nullable', 'email', 'max:254'],
            'birthday' => ['sometimes', 'nullable', 'date'],
            'anniversary' => ['sometimes', 'nullable', 'date'],
            'contact_type' => ['sometimes', 'nullable', 'string', 'max:80'],
            'budget_range' => ['sometimes', 'nullable', 'string', 'max:120'],
            'address' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'city' => ['sometimes', 'nullable', 'string', 'max:120'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'vip_starred' => ['sometimes', 'boolean'],
            'life_status' => ['sometimes', 'in:alive,deceased,unknown'],
            'death_date' => ['sometimes', 'nullable', 'date'],
            'assigned_team_member_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'confirm_duplicate' => ['sometimes', 'boolean'],
        ]);

        [$actorId] = $this->actor($request);
        $result = $contacts->create(
            $tenant,
            $data,
            $actorId,
            (bool) ($data['confirm_duplicate'] ?? false)
        );

        if (!$result['created']) {
            return $this->sendError(
                'Possible matching contacts were found. Review them before confirming a separate contact.',
                ['duplicate_candidates' => $result['duplicates']],
                409
            );
        }

        return $this->sendResponse($result['contact'], 'Contact created.', 201);
    }

    public function update(Request $request, string $contactId, TenantContext $tenant, ContactWriteService $contacts): JsonResponse
    {
        $data = $request->validate([
            'prefix' => ['sometimes', 'nullable', 'string', 'max:40'],
            'first_name' => ['sometimes', 'required', 'string', 'max:180'],
            'middle_name' => ['sometimes', 'nullable', 'string', 'max:180'],
            'last_name' => ['sometimes', 'nullable', 'string', 'max:180'],
            'display_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'nickname' => ['sometimes', 'nullable', 'string', 'max:120'],
            'company' => ['sometimes', 'nullable', 'string', 'max:255'],
            'primary_phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'wa_phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'email' => ['sometimes', 'nullable', 'email', 'max:254'],
            'birthday' => ['sometimes', 'nullable', 'date'],
            'anniversary' => ['sometimes', 'nullable', 'date'],
            'contact_type' => ['sometimes', 'nullable', 'string', 'max:80'],
            'budget_range' => ['sometimes', 'nullable', 'string', 'max:120'],
            'address' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'city' => ['sometimes', 'nullable', 'string', 'max:120'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'vip_starred' => ['sometimes', 'boolean'],
            'life_status' => ['sometimes', 'in:alive,deceased,unknown'],
            'death_date' => ['sometimes', 'nullable', 'date'],
            'assigned_team_member_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
        ]);

        if ($data === []) {
            return $this->sendError('At least one editable field must be supplied.', [], 422);
        }

        [$actorId] = $this->actor($request);
        $contact = $contacts->update($tenant, $contactId, $data, $actorId);

        return $contact === null
            ? $this->sendError('Contact not found.', [], 404)
            : $this->sendResponse($contact, 'Contact updated.');
    }

    public function destroy(Request $request, string $contactId, TenantContext $tenant, ContactWriteService $contacts): JsonResponse
    {
        $data = $request->validate([
            'reason' => ['required', 'string', 'max:500'],
        ]);

        [$actorId] = $this->actor($request);
        $archived = $contacts->archive($tenant, $contactId, $data['reason'], $actorId);

        return $archived
            ? $this->sendResponse(['id' => $contactId, 'archived' => true], 'Contact archived.')
            : $this->sendError('Contact not found.', [], 404);
    }

    /** @return array{0: ?string} */
    private function actor(Request $request): array
    {
        $context = $request->attributes->get('website_tenant', []);
        return [is_array($context) && !empty($context['user_id']) ? (string) $context['user_id'] : null];
    }
}

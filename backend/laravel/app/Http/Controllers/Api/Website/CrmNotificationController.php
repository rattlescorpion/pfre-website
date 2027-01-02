<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Services\Crm\CrmNotificationInbox;
use App\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CrmNotificationController extends BaseApiController
{
    public function index(Request $request, TenantContext $tenant, CrmNotificationInbox $inbox): JsonResponse
    {
        $context = $request->attributes->get('website_tenant', []);
        $membershipId = is_array($context) ? (string) ($context['membership_id'] ?? '') : '';

        if ($membershipId === '') {
            return $this->sendError('Authenticated organization membership is required.', [], 403);
        }

        return $this->sendResponse(
            $inbox->listForMembership($tenant->organizationId(), $membershipId),
            'Notifications retrieved.'
        );
    }

    public function markRead(
        Request $request,
        string $notificationId,
        TenantContext $tenant,
        CrmNotificationInbox $inbox
    ): JsonResponse {
        $context = $request->attributes->get('website_tenant', []);
        $membershipId = is_array($context) ? (string) ($context['membership_id'] ?? '') : '';

        if ($membershipId === '') {
            return $this->sendError('Authenticated organization membership is required.', [], 403);
        }

        $updated = $inbox->markRead($tenant->organizationId(), $membershipId, $notificationId);

        return $updated
            ? $this->sendResponse(['id' => $notificationId, 'read' => true], 'Notification marked as read.')
            : $this->sendError('Notification not found.', [], 404);
    }

    public function linkTeamMember(
        Request $request,
        TenantContext $tenant,
        CrmNotificationInbox $inbox
    ): JsonResponse {
        $data = $request->validate([
            'team_member_id' => ['required', 'integer', 'min:1'],
            'membership_id' => ['required', 'uuid'],
        ]);

        $context = $request->attributes->get('website_tenant', []);
        $actorId = is_array($context) && !empty($context['user_id'])
            ? (string) $context['user_id']
            : null;

        $inbox->linkTeamMemberAccount(
            $tenant->organizationId(),
            (int) $data['team_member_id'],
            (string) $data['membership_id'],
            $actorId
        );

        return $this->sendResponse(['linked' => true], 'Team member account linked.');
    }
}

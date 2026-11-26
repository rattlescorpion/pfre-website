<?php

declare(strict_types=1);

namespace App\Services\Crm;

use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

final class CrmNotificationInbox
{
    /**
     * Link a directory member to an active account in the same organization.
     * The calling controller must authorize the actor (team-management permission)
     * before invoking this method.
     */
    public function linkTeamMemberAccount(
        string $organizationId,
        int $teamMemberId,
        string $membershipId,
        ?string $linkedByUserId
    ): void {
        DB::transaction(function () use ($organizationId, $teamMemberId, $membershipId, $linkedByUserId): void {
            $teamMember = DB::table('pfre_team_members')
                ->where('organization_id', $organizationId)
                ->where('id', $teamMemberId)
                ->where('status', 'active')
                ->exists();

            $membership = DB::table('organization_memberships')
                ->where('organization_id', $organizationId)
                ->where('id', $membershipId)
                ->where('status', 'active')
                ->exists();

            if (!$teamMember || !$membership) {
                throw new AuthorizationException('An active team member and active account membership in the same organization are required.');
            }

            if ($linkedByUserId !== null && !DB::table('app_users')->where('id', $linkedByUserId)->exists()) {
                throw new AuthorizationException('The linking actor is not a valid account.');
            }

            DB::table('pfre_team_member_accounts')->insert([
                'id' => (string) Str::uuid(),
                'organization_id' => $organizationId,
                'team_member_id' => $teamMemberId,
                'membership_id' => $membershipId,
                'linked_by_user_id' => $linkedByUserId,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        });
    }

    /**
     * Create one in-app reminder only if the lead still has this exact follow-up
     * instant and the recipient is the mapped, active assignee.
     */
    public function createAssignedLeadFollowUp(
        string $organizationId,
        string $leadId,
        string $recipientMembershipId,
        string $idempotencyKey,
        Carbon|string $scheduledFor
    ): bool {
        if ($idempotencyKey === '' || mb_strlen($idempotencyKey) > 240) {
            throw new InvalidArgumentException('A non-empty idempotency key of at most 240 characters is required.');
        }

        $instant = $scheduledFor instanceof Carbon
            ? $scheduledFor->copy()->utc()
            : Carbon::parse($scheduledFor)->utc();

        $lead = DB::table('pfre_crm_leads')
            ->where('organization_id', $organizationId)
            ->where('id', $leadId)
            ->whereNull('deleted_at')
            ->first(['id', 'name', 'assigned_team_member_id', 'follow_up_at_time']);

        if ($lead === null || $lead->assigned_team_member_id === null || $lead->follow_up_at_time === null) {
            return false;
        }

        // Compare instants, not database-formatted strings: SQLite and PostgreSQL
        // serialize timestamptz values differently.
        if (!Carbon::parse($lead->follow_up_at_time)->utc()->equalTo($instant)) {
            return false;
        }

        $recipientIsCurrentAssignee = DB::table('pfre_team_member_accounts as account')
            ->join('pfre_team_members as member', function ($join): void {
                $join->on('member.organization_id', '=', 'account.organization_id')
                    ->on('member.id', '=', 'account.team_member_id');
            })
            ->join('organization_memberships as membership', function ($join): void {
                $join->on('membership.organization_id', '=', 'account.organization_id')
                    ->on('membership.id', '=', 'account.membership_id');
            })
            ->where('account.organization_id', $organizationId)
            ->where('account.team_member_id', $lead->assigned_team_member_id)
            ->where('account.membership_id', $recipientMembershipId)
            ->where('member.status', 'active')
            ->where('membership.status', 'active')
            ->exists();

        if (!$recipientIsCurrentAssignee) {
            return false;
        }

        $inserted = DB::table('pfre_crm_notifications')->insertOrIgnore([
            'id' => (string) Str::uuid(),
            'organization_id' => $organizationId,
            'recipient_membership_id' => $recipientMembershipId,
            'idempotency_key' => $idempotencyKey,
            'category' => 'crm_follow_up',
            'title' => 'Lead follow-up due',
            'body' => 'Follow up with '.$lead->name.'.',
            'resource_type' => 'crm_lead',
            'resource_id' => (string) $lead->id,
            'scheduled_for' => $instant,
            'created_at' => now(),
            'metadata' => json_encode(['lead_id' => (string) $lead->id], JSON_THROW_ON_ERROR),
        ]);

        return $inserted === 1;
    }

    /** @return array<int, object> */
    public function listForMembership(string $organizationId, string $membershipId, int $limit = 50): array
    {
        if ($limit < 1 || $limit > 100) {
            throw new InvalidArgumentException('Notification limit must be between 1 and 100.');
        }

        return DB::table('pfre_crm_notifications')
            ->where('organization_id', $organizationId)
            ->where('recipient_membership_id', $membershipId)
            ->orderByDesc('created_at')
            ->limit($limit)
            ->get()
            ->all();
    }

    public function markRead(string $organizationId, string $membershipId, string $notificationId): bool
    {
        return DB::table('pfre_crm_notifications')
            ->where('organization_id', $organizationId)
            ->where('recipient_membership_id', $membershipId)
            ->where('id', $notificationId)
            ->whereNull('read_at')
            ->update(['read_at' => now()]) === 1;
    }
}

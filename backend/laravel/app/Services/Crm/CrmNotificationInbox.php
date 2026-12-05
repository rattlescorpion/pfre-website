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

        // Persist the recipient + exact follow-up instant already notified. This
        // lets a changed assignment or rescheduled follow-up become eligible again.
        $currentCursorLead = DB::table('pfre_crm_leads')
            ->where('organization_id', $organizationId)
            ->where('id', $leadId)
            ->where('assigned_team_member_id', $lead->assigned_team_member_id)
            ->first(['follow_up_at_time']);

        if (
            $currentCursorLead !== null
            && $currentCursorLead->follow_up_at_time !== null
            && Carbon::parse($currentCursorLead->follow_up_at_time)->utc()->equalTo($instant)
        ) {
            DB::table('pfre_crm_leads')
                ->where('organization_id', $organizationId)
                ->where('id', $leadId)
                ->where('assigned_team_member_id', $lead->assigned_team_member_id)
                ->update([
                    'follow_up_notified_at' => now(),
                    'follow_up_notified_for' => $instant,
                    'follow_up_notified_membership_id' => $recipientMembershipId,
                ]);
        }

        return $inserted === 1;
    }

    /**
     * Dispatch due follow-ups to the currently mapped active assignee.
     * The due instant is the lead's own follow_up_at_time (zero advance offset).
     *
     * @return array{scanned:int,created:int,skipped:int}
     */
    public function dispatchDueFollowUps(int $limit = 500): array
    {
        if ($limit < 1 || $limit > 2000) {
            throw new InvalidArgumentException('Dispatch limit must be between 1 and 2000.');
        }

        $stats = ['scanned' => 0, 'created' => 0, 'skipped' => 0];
        $now = Carbon::now('UTC');
        $driver = DB::connection()->getDriverName();

        DB::table('pfre_crm_leads as lead')
            ->join('pfre_team_member_accounts as account', function ($join): void {
                $join->on('account.organization_id', '=', 'lead.organization_id')
                    ->on('account.team_member_id', '=', 'lead.assigned_team_member_id');
            })
            ->join('pfre_team_members as member', function ($join): void {
                $join->on('member.organization_id', '=', 'account.organization_id')
                    ->on('member.id', '=', 'account.team_member_id');
            })
            ->join('organization_memberships as membership', function ($join): void {
                $join->on('membership.organization_id', '=', 'account.organization_id')
                    ->on('membership.id', '=', 'account.membership_id');
            })
            ->whereNotNull('lead.follow_up_at_time')
            ->where('lead.follow_up_at_time', '<=', $now)
            ->whereNull('lead.deleted_at')
            // A persisted notification is the durable idempotency guard. This
            // avoids driver-specific timestamp serialization differences in the
            // lead's follow_up_notified_for marker.
            ->whereNotExists(function ($query): void {
                $query->selectRaw('1')
                    ->from('pfre_crm_notifications as existing')
                    ->whereColumn('existing.organization_id', 'lead.organization_id')
                    ->whereColumn('existing.recipient_membership_id', 'account.membership_id')
                    ->where('existing.category', 'crm_follow_up')
                    ->where('existing.resource_type', 'crm_lead')
                    ->whereColumn('existing.resource_id', 'lead.id')
                    ->whereColumn('existing.scheduled_for', 'lead.follow_up_at_time');
            })
            ->whereNotIn('lead.stage', ['closed', 'lost'])
            ->where('member.status', 'active')
            ->where('membership.status', 'active')
            ->select([
                'lead.id as lead_id',
                'lead.organization_id',
                'lead.follow_up_at_time',
                'lead.follow_up_notified_for',
                'lead.follow_up_notified_membership_id',
                'account.membership_id',
            ])
            ->orderBy('lead.id')
            ->limit($limit)
            ->get()
            ->each(function ($row) use (&$stats): void {
                $scheduled = Carbon::parse($row->follow_up_at_time)->utc();
                $alreadyNotifiedFor = $row->follow_up_notified_for !== null
                    ? Carbon::parse($row->follow_up_notified_for)->utc()
                    : null;

                // Compare normalized instants in PHP: SQLite and PostgreSQL
                // serialize timestamptz values differently. A changed assignee
                // or rescheduled instant remains eligible for a new reminder.
                if (
                    $alreadyNotifiedFor !== null
                    && $alreadyNotifiedFor->equalTo($scheduled)
                    && (string) $row->follow_up_notified_membership_id === (string) $row->membership_id
                ) {
                    return;
                }

                $stats['scanned']++;
                $key = 'crm-follow-up:'.$row->lead_id.':'.$scheduled->format('Ymd\\THis\\Z');

                try {
                    $created = $this->createAssignedLeadFollowUp(
                        (string) $row->organization_id,
                        (string) $row->lead_id,
                        (string) $row->membership_id,
                        $key,
                        $scheduled
                    );
                    $stats[$created ? 'created' : 'skipped']++;
                } catch (\Throwable $exception) {
                    report($exception);
                    $stats['skipped']++;
                }
            });

        return $stats;
    }

    /**
     * Create idempotent expiry reminders for the active membership of the
     * agreement's assigned user (or creator when no assignee is set).
     *
     * @return array{scanned:int,created:int,skipped:int}
     */
    public function dispatchLeaveLicenseExpiryReminders(int $limit = 500): array
    {
        if ($limit < 1 || $limit > 2000) {
            throw new InvalidArgumentException('Dispatch limit must be between 1 and 2000.');
        }

        $today = Carbon::today();
        $cutoff = $today->copy()->addDays(30);
        $stats = ['scanned' => 0, 'created' => 0, 'skipped' => 0];

        $agreements = DB::table('public.leave_license_agreements as agreement')
            ->join('public.organization_memberships as membership', function ($join): void {
                $join->on('membership.organization_id', '=', 'agreement.organization_id')
                    ->on('membership.user_id', '=', DB::raw('COALESCE(agreement.assigned_to_user_id, agreement.created_by_user_id)'));
            })
            ->leftJoin('public.properties as property', function ($join): void {
                $join->on('property.organization_id', '=', 'agreement.organization_id')
                    ->on('property.id', '=', 'agreement.property_id');
            })
            ->where('membership.status', 'active')
            ->whereNotNull('agreement.expiry_date')
            ->whereNull('agreement.deleted_at')
            ->whereNotIn('agreement.status', ['closed', 'cancelled'])
            ->whereDate('agreement.expiry_date', '>=', $today->toDateString())
            ->whereDate('agreement.expiry_date', '<=', $cutoff->toDateString())
            ->select([
                'agreement.id',
                'agreement.organization_id',
                'agreement.agreement_ref',
                'agreement.expiry_date',
                'membership.id as recipient_membership_id',
                'property.title as property_title',
            ])
            ->orderBy('agreement.expiry_date')
            ->limit($limit)
            ->get();

        foreach ($agreements as $agreement) {
            $stats['scanned']++;
            $expiry = Carbon::parse($agreement->expiry_date)->startOfDay();
            $daysRemaining = $today->diffInDays($expiry, false);
            foreach ([30, 7, 1] as $window) {
                if ($daysRemaining > $window) {
                    continue;
                }

                $key = 'leave-license-expiry:'.$agreement->id.':'.$expiry->format('Ymd').':'.$window;
                $created = DB::table('public.pfre_crm_notifications')->insertOrIgnore([
                    'id' => (string) Str::uuid(),
                    'organization_id' => $agreement->organization_id,
                    'recipient_membership_id' => $agreement->recipient_membership_id,
                    'idempotency_key' => $key,
                    'category' => 'leave_license_expiry',
                    'title' => 'Leave & Licence expiry approaching',
                    'body' => trim(($agreement->property_title ?: 'Property').' — agreement '.($agreement->agreement_ref ?: substr((string) $agreement->id, 0, 8)).' expires on '.$expiry->toDateString().'.'),
                    'resource_type' => 'leave_license_agreement',
                    'resource_id' => (string) $agreement->id,
                    'scheduled_for' => now(),
                    'created_at' => now(),
                    'metadata' => json_encode([
                        'agreement_id' => (string) $agreement->id,
                        'expiry_date' => $expiry->toDateString(),
                        'days_remaining' => $daysRemaining,
                        'reminder_window_days' => $window,
                    ], JSON_THROW_ON_ERROR),
                ]);
                $stats[$created === 1 ? 'created' : 'skipped']++;
            }
        }

        return $stats;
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

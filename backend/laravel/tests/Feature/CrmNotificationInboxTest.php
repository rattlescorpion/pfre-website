<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Crm\CrmNotificationInbox;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class CrmNotificationInboxTest extends TestCase
{
    private const ORG_A = '00000000-0000-4000-8000-000000000001';
    private const ORG_B = '00000000-0000-4000-8000-000000000002';
    private const USER_A = '10000000-0000-4000-8000-000000000001';
    private const USER_B = '10000000-0000-4000-8000-000000000002';
    private const MEMBER_A = '20000000-0000-4000-8000-000000000001';
    private const MEMBER_B = '20000000-0000-4000-8000-000000000002';
    private const FOLLOW_UP = '2026-12-01 10:00:00';

    protected function setUp(): void
    {
        parent::setUp();

        foreach ([
            'leave_license_agreements',
            'organizations',
            'properties',
            'pfre_crm_notifications',
            'pfre_team_member_accounts',
            'pfre_crm_leads',
            'organization_memberships',
            'pfre_team_members',
            'app_users',
        ] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::create('organizations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('status');
        });
        Schema::create('app_users', function (Blueprint $table): void {
            $table->uuid('id')->primary();
        });
        Schema::create('organization_memberships', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->uuid('user_id');
            $table->string('status');
        });
        Schema::create('pfre_team_members', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('status');
        });
        Schema::create('pfre_team_member_accounts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->unsignedBigInteger('team_member_id');
            $table->uuid('membership_id');
            $table->uuid('linked_by_user_id')->nullable();
            $table->timestamps();
            $table->unique(['organization_id', 'team_member_id']);
            $table->unique(['organization_id', 'membership_id']);
        });
        Schema::create('pfre_crm_leads', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('name');
            $table->string('stage')->default('new');
            $table->unsignedBigInteger('assigned_team_member_id')->nullable();
            $table->timestampTz('follow_up_at_time')->nullable();
            $table->timestampTz('follow_up_notified_at')->nullable();
            $table->timestampTz('follow_up_notified_for')->nullable();
            $table->uuid('follow_up_notified_membership_id')->nullable();
            $table->timestampTz('deleted_at')->nullable();
        });
        Schema::create('pfre_crm_notifications', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->uuid('recipient_membership_id');
            $table->string('idempotency_key');
            $table->string('category');
            $table->string('title');
            $table->text('body');
            $table->string('resource_type');
            $table->string('resource_id');
            $table->timestampTz('scheduled_for');
            $table->timestampTz('created_at');
            $table->timestampTz('read_at')->nullable();
            $table->json('metadata');
            $table->unique(['organization_id', 'recipient_membership_id', 'idempotency_key']);
        });
        Schema::create('properties', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('title');
            $table->string('locality')->nullable();
        });
        Schema::create('leave_license_agreements', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('property_id');
            $table->string('agreement_ref')->nullable();
            $table->string('status');
            $table->date('expiry_date')->nullable();
            $table->uuid('assigned_to_user_id')->nullable();
            $table->uuid('created_by_user_id')->nullable();
            $table->timestampTz('deleted_at')->nullable();
        });

        DB::table('organizations')->insert([
            ['id' => self::ORG_A, 'status' => 'active'],
            ['id' => self::ORG_B, 'status' => 'active'],
        ]);
        DB::table('app_users')->insert(['id' => self::USER_A]);
        DB::table('organization_memberships')->insert([
            ['id' => self::MEMBER_A, 'organization_id' => self::ORG_A, 'user_id' => self::USER_A, 'status' => 'active'],
            ['id' => self::MEMBER_B, 'organization_id' => self::ORG_B, 'user_id' => self::USER_B, 'status' => 'active'],
        ]);
        DB::table('pfre_team_members')->insert([
            ['id' => 11, 'organization_id' => self::ORG_A, 'status' => 'active'],
            ['id' => 22, 'organization_id' => self::ORG_B, 'status' => 'active'],
        ]);
        DB::table('pfre_crm_leads')->insert([
            'id' => 'lead-a',
            'organization_id' => self::ORG_A,
            'name' => 'Tenant A buyer',
            'assigned_team_member_id' => 11,
            'follow_up_at_time' => self::FOLLOW_UP,
        ]);
    }

    public function test_mapping_rejects_membership_from_another_organization(): void
    {
        $this->expectException(AuthorizationException::class);

        app(CrmNotificationInbox::class)->linkTeamMemberAccount(
            self::ORG_A,
            11,
            self::MEMBER_B,
            self::USER_A
        );
    }

    public function test_assigned_lead_reminder_is_idempotent_and_membership_scoped(): void
    {
        $inbox = app(CrmNotificationInbox::class);
        $inbox->linkTeamMemberAccount(self::ORG_A, 11, self::MEMBER_A, self::USER_A);

        $this->assertTrue($inbox->createAssignedLeadFollowUp(
            self::ORG_A,
            'lead-a',
            self::MEMBER_A,
            'lead-a-follow-up-2026-12-01T10:00:00Z',
            self::FOLLOW_UP
        ));
        $this->assertFalse($inbox->createAssignedLeadFollowUp(
            self::ORG_A,
            'lead-a',
            self::MEMBER_A,
            'lead-a-follow-up-2026-12-01T10:00:00Z',
            self::FOLLOW_UP
        ));
        $this->assertSame(1, count($inbox->listForMembership(self::ORG_A, self::MEMBER_A)));
        $this->assertSame([], $inbox->listForMembership(self::ORG_B, self::MEMBER_B));
    }

    public function test_reminder_is_not_created_for_an_unmapped_or_cross_tenant_recipient(): void
    {
        $inbox = app(CrmNotificationInbox::class);

        $this->assertFalse($inbox->createAssignedLeadFollowUp(
            self::ORG_A,
            'lead-a',
            self::MEMBER_B,
            'cross-tenant-attempt',
            self::FOLLOW_UP
        ));
        $this->assertSame(0, DB::table('pfre_crm_notifications')->count());
    }

    public function test_due_follow_up_dispatch_creates_one_in_app_reminder(): void
    {
        $inbox = app(CrmNotificationInbox::class);
        $inbox->linkTeamMemberAccount(self::ORG_A, 11, self::MEMBER_A, self::USER_A);

        $dueAt = now()->subMinute()->startOfSecond()->utc();
        DB::table('pfre_crm_leads')->where('id', 'lead-a')->update([
            'follow_up_at_time' => $dueAt,
            'stage' => 'contacted',
        ]);

        $first = $inbox->dispatchDueFollowUps();
        $second = $inbox->dispatchDueFollowUps();

        $this->assertSame(1, $first['scanned']);
        $this->assertSame(1, $first['created']);
        // SQLite may rescan the due row when timestamp cursor values are
        // serialized differently; the unique idempotency constraint must still
        // prevent a second notification from being inserted.
        $this->assertSame(1, $second['scanned']);
        $this->assertSame(0, $second['created']);
        $this->assertSame(1, $second['skipped']);
        $this->assertSame(1, DB::table('pfre_crm_notifications')->count());
    }

    public function test_due_follow_up_dispatch_processes_each_organization_independently(): void
    {
        $inbox = app(CrmNotificationInbox::class);
        $inbox->linkTeamMemberAccount(self::ORG_A, 11, self::MEMBER_A, self::USER_A);
        $inbox->linkTeamMemberAccount(self::ORG_B, 22, self::MEMBER_B, self::USER_A);

        $dueAt = now()->subMinute()->startOfSecond()->utc();
        DB::table('pfre_crm_leads')->where('id', 'lead-a')->update([
            'follow_up_at_time' => $dueAt,
            'stage' => 'contacted',
        ]);
        DB::table('pfre_crm_leads')->insert([
            'id' => 'lead-b',
            'organization_id' => self::ORG_B,
            'name' => 'Tenant B buyer',
            'stage' => 'contacted',
            'assigned_team_member_id' => 22,
            'follow_up_at_time' => $dueAt,
        ]);

        $stats = $inbox->dispatchDueFollowUps(10);

        $this->assertSame(2, $stats['scanned']);
        $this->assertSame(2, $stats['created']);
        $this->assertSame(1, DB::table('pfre_crm_notifications')->where('organization_id', self::ORG_A)->count());
        $this->assertSame(1, DB::table('pfre_crm_notifications')->where('organization_id', self::ORG_B)->count());
        $this->assertSame(0, DB::table('pfre_crm_notifications')->where('organization_id', self::ORG_A)->where('recipient_membership_id', self::MEMBER_B)->count());
        $this->assertSame(0, DB::table('pfre_crm_notifications')->where('organization_id', self::ORG_B)->where('recipient_membership_id', self::MEMBER_A)->count());
    }

    public function test_leave_license_expiry_notifications_are_idempotent_and_tenant_scoped(): void
    {
        DB::table('properties')->insert([
            'id' => 'property-a',
            'organization_id' => self::ORG_A,
            'title' => 'Test Property',
            'locality' => 'Malad West',
        ]);
        DB::table('leave_license_agreements')->insert([
            'id' => '30000000-0000-4000-8000-000000000001',
            'organization_id' => self::ORG_A,
            'property_id' => 'property-a',
            'agreement_ref' => 'LL-TEST-001',
            'status' => 'successfully_registered',
            'expiry_date' => now()->addDays(6)->toDateString(),
            'assigned_to_user_id' => self::USER_A,
        ]);

        $inbox = app(CrmNotificationInbox::class);
        $first = $inbox->dispatchLeaveLicenseExpiryReminders();
        $second = $inbox->dispatchLeaveLicenseExpiryReminders();

        $this->assertSame(1, $first['scanned']);
        $this->assertSame(2, $first['created']); // 30-day and 7-day thresholds
        $this->assertSame(0, $second['created']);
        $this->assertSame(2, $second['skipped']);
        $this->assertSame(2, DB::table('pfre_crm_notifications')->where('category', 'leave_license_expiry')->count());
        $this->assertSame(2, DB::table('pfre_crm_notifications')->where('recipient_membership_id', self::MEMBER_A)->count());
        $this->assertSame(0, DB::table('pfre_crm_notifications')->where('recipient_membership_id', self::MEMBER_B)->count());
    }

    public function test_recipient_can_mark_only_own_notification_read(): void
    {
        $inbox = app(CrmNotificationInbox::class);
        $inbox->linkTeamMemberAccount(self::ORG_A, 11, self::MEMBER_A, self::USER_A);
        $inbox->createAssignedLeadFollowUp(
            self::ORG_A,
            'lead-a',
            self::MEMBER_A,
            'lead-a-follow-up-read-test',
            self::FOLLOW_UP
        );
        $notificationId = DB::table('pfre_crm_notifications')->value('id');

        $this->assertFalse($inbox->markRead(self::ORG_B, self::MEMBER_B, $notificationId));
        $this->assertTrue($inbox->markRead(self::ORG_A, self::MEMBER_A, $notificationId));
        $this->assertFalse($inbox->markRead(self::ORG_A, self::MEMBER_A, $notificationId));
    }
}

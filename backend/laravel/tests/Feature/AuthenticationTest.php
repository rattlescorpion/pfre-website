<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class AuthenticationTest extends TestCase
{
    private string $userId = '11111111-1111-4111-8111-111111111111';
    private string $organizationId = '22222222-2222-4222-8222-222222222222';
    private string $membershipId = '33333333-3333-4333-8333-333333333333';
    private string $roleId = '44444444-4444-4444-8444-444444444444';

    protected function setUp(): void
    {
        parent::setUp();

        config(['app.session_secret' => 'test-session-secret-at-least-32-characters-long']);

        if (!Schema::hasTable('app_users')) {
            Schema::create('app_users', function (Blueprint $table): void {
                $table->uuid('id')->primary();
                $table->string('email')->unique();
                $table->text('password_hash')->nullable();
                $table->string('full_name');
                $table->string('status')->default('pending');
                $table->timestampTz('last_login_at')->nullable();
                $table->timestampTz('created_at')->nullable();
                $table->timestampTz('updated_at')->nullable();
            });
        }

        if (!Schema::hasTable('organizations')) {
            Schema::create('organizations', function (Blueprint $table): void {
                $table->uuid('id')->primary();
                $table->string('name');
                $table->string('slug');
                $table->string('status')->default('active');
            });
        }

        if (!Schema::hasTable('organization_memberships')) {
            Schema::create('organization_memberships', function (Blueprint $table): void {
                $table->uuid('id')->primary();
                $table->uuid('organization_id');
                $table->uuid('user_id');
                $table->string('status')->default('invited');
                $table->timestamp('created_at')->nullable();
            });
        }

        if (!Schema::hasTable('roles')) {
            Schema::create('roles', function (Blueprint $table): void {
                $table->uuid('id')->primary();
                $table->uuid('organization_id');
                $table->string('role_key');
                $table->string('name');
            });
        }

        if (!Schema::hasTable('membership_roles')) {
            Schema::create('membership_roles', function (Blueprint $table): void {
                $table->uuid('organization_id');
                $table->uuid('membership_id');
                $table->uuid('role_id');
            });
        }

        DB::table('app_users')->insert([
            'id' => $this->userId,
            'email' => 'owner@example.test',
            'password_hash' => Hash::make('Correct-Horse-Battery-1'),
            'full_name' => 'PFRE Test Owner',
            'status' => 'active',
        ]);
        DB::table('organizations')->insert([
            'id' => $this->organizationId,
            'name' => 'PFRE Test Organization',
            'slug' => 'pfre-test',
            'status' => 'active',
        ]);
        DB::table('organization_memberships')->insert([
            'id' => $this->membershipId,
            'organization_id' => $this->organizationId,
            'user_id' => $this->userId,
            'status' => 'active',
            'created_at' => now(),
        ]);
        DB::table('roles')->insert([
            'id' => $this->roleId,
            'organization_id' => $this->organizationId,
            'role_key' => 'owner',
            'name' => 'Owner',
        ]);
        DB::table('membership_roles')->insert([
            'organization_id' => $this->organizationId,
            'membership_id' => $this->membershipId,
            'role_id' => $this->roleId,
        ]);
    }

    public function test_valid_canonical_account_can_sign_in_with_shared_session_cookie(): void
    {
        $response = $this->post(route('login.store'), [
            'email' => 'OWNER@example.test',
            'password' => 'Correct-Horse-Battery-1',
        ])->assertRedirect(route('dashboard'));

        $cookie = strtolower((string) $response->headers->get('Set-Cookie'));
        $this->assertStringContainsString('__host-pfre_session=', $cookie);
        $this->assertStringContainsString('httponly', $cookie);
        $this->assertStringContainsString('secure', $cookie);
        $this->assertStringContainsString('samesite=lax', $cookie);

        preg_match('/__host-pfre_session=([^;]+)/i', (string) $response->headers->get('Set-Cookie'), $matches);
        $this->assertNotEmpty($matches[1] ?? null);
        [$payload, $signature] = explode('.', $matches[1], 2);
        $expected = rtrim(strtr(base64_encode(hash_hmac('sha256', $payload, 'test-session-secret-at-least-32-characters-long', true)), '+/', '-_'), '=');
        $this->assertTrue(hash_equals($expected, $signature));
        $decoded = json_decode(base64_decode(strtr($payload, '-_', '+/')), true);
        $this->assertSame('owner@example.test', $decoded['email']);
        $this->assertSame('owner', $decoded['role']);
        $this->assertGreaterThan(time(), $decoded['exp']);
    }

    public function test_invalid_password_is_rejected_without_issuing_a_session(): void
    {
        $response = $this->from(route('login'))->post(route('login.store'), [
            'email' => 'owner@example.test',
            'password' => 'incorrect-password',
        ])->assertRedirect(route('login'))->assertSessionHasErrors('email');

        $this->assertStringNotContainsString('__Host-pfre_session=', (string) $response->headers->get('Set-Cookie'));
    }

    public function test_account_without_active_membership_cannot_sign_in(): void
    {
        DB::table('organization_memberships')->where('id', $this->membershipId)->update(['status' => 'removed']);

        $this->from(route('login'))->post(route('login.store'), [
            'email' => 'owner@example.test',
            'password' => 'Correct-Horse-Battery-1',
        ])->assertRedirect(route('login'))->assertSessionHasErrors('email');
    }

    public function test_account_with_multiple_active_organizations_is_not_issued_ambiguous_session(): void
    {
        $secondOrganizationId = '55555555-5555-4555-8555-555555555555';
        $secondMembershipId = '66666666-6666-4666-8666-666666666666';

        DB::table('organizations')->insert([
            'id' => $secondOrganizationId,
            'name' => 'Second Test Organization',
            'slug' => 'second-test',
            'status' => 'active',
        ]);
        DB::table('organization_memberships')->insert([
            'id' => $secondMembershipId,
            'organization_id' => $secondOrganizationId,
            'user_id' => $this->userId,
            'status' => 'active',
            'created_at' => now(),
        ]);

        $this->from(route('login'))->post(route('login.store'), [
            'email' => 'owner@example.test',
            'password' => 'Correct-Horse-Battery-1',
        ])->assertRedirect(route('login'))->assertSessionHasErrors('email');
    }
}

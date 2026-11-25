<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class AuthenticationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['services.pfre.admin_email' => 'owner@example.test']);
        config(['services.pfre.admin_password' => 'Owner-Only-Test-Password']);
        config(['app.session_secret' => 'test-session-secret-at-least-32-characters-long']);

        if (!Schema::hasTable('users')) {
            Schema::create('users', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->string('email')->unique();
                $table->timestamp('email_verified_at')->nullable();
                $table->string('password');
                $table->string('status')->default('active');
                $table->unsignedInteger('failed_logins')->default(0);
                $table->timestamp('locked_until')->nullable();
                $table->timestamp('last_login_at')->nullable();
                $table->string('last_login_ip')->nullable();
                $table->boolean('two_factor_enabled')->default(false);
                $table->rememberToken();
                $table->timestamps();
                $table->softDeletes();
            });
        }

        if (!Schema::hasTable('audit_logs')) {
            Schema::create('audit_logs', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id')->nullable();
                $table->string('event');
                $table->string('auditable_type');
                $table->unsignedBigInteger('auditable_id')->nullable();
                $table->json('old_values')->nullable();
                $table->json('new_values')->nullable();
                $table->string('ip_address', 45)->nullable();
                $table->text('user_agent')->nullable();
                $table->timestamps();
            });
        }
    }

    public function test_owner_can_sign_in_and_receive_the_shared_pfre_session_cookie(): void
    {
        $response = $this->post(route('login.store'), [
            'email' => 'OWNER@example.test',
            'password' => 'Owner-Only-Test-Password',
        ])->assertRedirect(route('dashboard'));

        $cookie = (string) $response->headers->get('Set-Cookie');
        $cookieAttributes = strtolower($cookie);
        $this->assertStringContainsString('__host-pfre_session=', $cookieAttributes);
        $this->assertStringContainsString('httponly', $cookieAttributes);
        $this->assertStringContainsString('secure', $cookieAttributes);
        $this->assertStringContainsString('samesite=lax', $cookieAttributes);

        preg_match('/__host-pfre_session=([^;]+)/i', $cookie, $matches);
        $this->assertNotEmpty($matches[1] ?? null);
        [$payload, $signature] = explode('.', $matches[1], 2);
        $expected = rtrim(strtr(base64_encode(hash_hmac('sha256', $payload, 'test-session-secret-at-least-32-characters-long', true)), '+/', '-_'), '=');
        $this->assertTrue(hash_equals($expected, $signature));
        $decoded = json_decode(base64_decode(strtr($payload, '-_', '+/')), true);
        $this->assertSame('owner@example.test', $decoded['email']);
        $this->assertSame('owner', $decoded['role']);
        $this->assertGreaterThan(time(), $decoded['exp']);
    }

    public function test_invalid_owner_password_is_rejected_without_issuing_a_session(): void
    {
        $this->from(route('login'))->post(route('login.store'), [
            'email' => 'owner@example.test',
            'password' => 'incorrect',
        ])->assertRedirect(route('login'))->assertSessionHasErrors('email');

        $this->assertGuest();
    }

    public function test_two_factor_enabled_account_is_not_allowed_to_bypass_second_factor(): void
    {
        User::factory()->create([
            'email' => 'protected@example.test',
            'password' => bcrypt('Correct-Horse-Battery-1'),
            'status' => 'active',
            'two_factor_enabled' => true,
        ]);

        $this->from(route('login'))->post(route('login.store'), [
            'email' => 'protected@example.test',
            'password' => 'Correct-Horse-Battery-1',
        ])->assertRedirect(route('login'))->assertSessionHasErrors('email');

        $this->assertGuest();
    }

    public function test_locked_account_cannot_sign_in(): void
    {
        User::factory()->create([
            'email' => 'locked@example.test',
            'password' => bcrypt('Correct-Horse-Battery-1'),
            'status' => 'locked',
            'locked_until' => now()->addMinutes(15),
        ]);

        $this->from(route('login'))->post(route('login.store'), [
            'email' => 'locked@example.test',
            'password' => 'Correct-Horse-Battery-1',
        ])->assertRedirect(route('login'))->assertSessionHasErrors('email');

        $this->assertGuest();
    }

    public function test_inactive_account_cannot_sign_in(): void
    {
        User::factory()->create([
            'email' => 'inactive@example.test',
            'password' => bcrypt('Correct-Horse-Battery-1'),
            'status' => 'inactive',
        ]);

        $this->from(route('login'))->post(route('login.store'), [
            'email' => 'inactive@example.test',
            'password' => 'Correct-Horse-Battery-1',
        ])->assertRedirect(route('login'))->assertSessionHasErrors('email');

        $this->assertGuest();
    }

}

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
    }

    public function test_user_can_sign_in_and_sign_out(): void
    {
        $this->withoutExceptionHandling();
        $user = User::factory()->create([
            'email' => 'agent@example.test',
            'password' => bcrypt('Correct-Horse-Battery-1'),
            'status' => 'active',
        ]);

        $this->post(route('login.store'), [
            'email' => 'agent@example.test',
            'password' => 'Correct-Horse-Battery-1',
        ])->assertRedirect(route('dashboard'));

        $this->assertAuthenticatedAs($user);

        $this->post(route('logout'))->assertRedirect(route('login'));

        $this->assertGuest();
    }

    public function test_invalid_password_is_rejected_and_counted(): void
    {
        $user = User::factory()->create([
            'email' => 'agent@example.test',
            'password' => bcrypt('Correct-Horse-Battery-1'),
            'status' => 'active',
        ]);

        $this->from(route('login'))->post(route('login.store'), [
            'email' => 'agent@example.test',
            'password' => 'incorrect',
        ])->assertRedirect(route('login'))->assertSessionHasErrors('email');

        $this->assertGuest();
        $this->assertSame(1, $user->fresh()->failed_logins);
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
}

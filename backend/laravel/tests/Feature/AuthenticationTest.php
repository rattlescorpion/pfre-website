<?php

namespace Tests\\Feature;

use Tests\\TestCase;

class AuthenticationTest extends TestCase
{
    public function test_guest_can_open_the_sign_in_page(): void
    {
        $this->get('/login')
            ->assertOk()
            ->assertSee('Sign in to PFRE Omni');
    }

    public function test_dashboard_redirects_guests_to_sign_in(): void
    {
        $this->get('/dashboard')
            ->assertRedirect('/login');
    }

    public function test_sign_in_rejects_invalid_credentials_input(): void
    {
        $this->from('/login')
            ->post('/login', ['email' => 'not-an-email', 'password' => ''])
            ->assertRedirect('/login')
            ->assertSessionHasErrors(['email', 'password']);
    }
}

<?php

declare(strict_types=1);

namespace App\\Http\\Controllers\\Auth;

use App\\Http\\Controllers\\Controller;
use Illuminate\\Http\\RedirectResponse;
use Illuminate\\Http\\Request;
use Illuminate\\View\\View;

final class LoginController extends Controller
{
    private const COOKIE_NAME = '__Host-pfre_session';
    private const SESSION_SECONDS = 43200;

    public function create(): View
    {
        return view('auth.login');
    }

    public function store(Request $request): RedirectResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email', 'max:254'],
            'password' => ['required', 'string', 'max:1024'],
        ]);

        $adminEmail = mb_strtolower(trim((string) config('services.pfre.admin_email')));
        $adminPassword = (string) config('services.pfre.admin_password');
        $secret = (string) config('app.session_secret');
        $email = mb_strtolower(trim($credentials['email']));

        if ($adminEmail === '' || $adminPassword === '' || strlen($secret) < 32) {
            return back()
                ->withErrors(['email' => 'Sign-in is temporarily unavailable. Please contact the administrator.'])
                ->onlyInput('email');
        }

        $emailMatches = hash_equals($adminEmail, $email);
        $passwordMatches = hash_equals($adminPassword, $credentials['password']);

        if (!$emailMatches || !$passwordMatches) {
            return back()
                ->withErrors(['email' => 'The supplied credentials are incorrect or this account is unavailable.'])
                ->onlyInput('email');
        }

        $payload = [
            'email' => $email,
            'role' => 'owner',
            'exp' => time() + self::SESSION_SECONDS,
        ];
        $encodedPayload = rtrim(strtr(base64_encode(json_encode($payload, JSON_THROW_ON_ERROR)), '+/', '-_'), '=');
        $signature = rtrim(strtr(base64_encode(hash_hmac('sha256', $encodedPayload, $secret, true)), '+/', '-_'), '=');
        $token = $encodedPayload . '.' . $signature;

        $request->session()->regenerate();

        return redirect()
            ->intended(route('dashboard'))
            ->withHeaders([
                'Set-Cookie' => self::COOKIE_NAME . '=' . $token
                    . '; Max-Age=' . self::SESSION_SECONDS
                    . '; Path=/; Secure; HttpOnly; SameSite=Lax',
                'Cache-Control' => 'no-store, max-age=0',
            ]);
    }

    public function destroy(Request $request): RedirectResponse
    {
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()
            ->route('login')
            ->withHeaders([
                'Set-Cookie' => self::COOKIE_NAME . '=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax',
                'Cache-Control' => 'no-store, max-age=0',
            ]);
    }
}

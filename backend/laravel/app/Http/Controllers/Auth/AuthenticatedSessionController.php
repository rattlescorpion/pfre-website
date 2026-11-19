<?php

namespace App\\Http\\Controllers\\Auth;

use App\\Http\\Controllers\\Controller;
use App\\Models\\User;
use Illuminate\\Http\\Request;
use Illuminate\\Support\\Facades\\Auth;
use Illuminate\\Validation\\ValidationException;

class AuthenticatedSessionController extends Controller
{
    public function create()
    {
        return view('auth.login');
    }

    public function store(Request $request)
    {
        $credentials = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'password' => ['required', 'string', 'max:1024'],
        ]);

        $user = User::where('email', $credentials['email'])->first();

        if ($user && $user->isLocked()) {
            throw ValidationException::withMessages([
                'email' => 'This account is temporarily locked. Please try again later or contact the administrator.',
            ]);
        }

        if (! Auth::attempt($credentials, $request->boolean('remember'))) {
            if ($user) {
                $user->recordFailedLogin();
            }

            throw ValidationException::withMessages([
                'email' => 'The supplied sign-in details are incorrect.',
            ]);
        }

        $authenticatedUser = Auth::user();

        if (! $authenticatedUser || $authenticatedUser->status !== 'active') {
            Auth::logout();

            throw ValidationException::withMessages([
                'email' => 'This account is not active. Please contact the administrator.',
            ]);
        }

        $request->session()->regenerate();
        $authenticatedUser->recordLogin((string) $request->ip());

        return redirect()->intended(route('dashboard'));
    }

    public function destroy(Request $request)
    {
        Auth::guard('web')->logout();

        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('login');
    }
}

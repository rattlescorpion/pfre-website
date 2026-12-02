<?php

declare(strict_types=1);

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\View\View;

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

        $secret = (string) config('app.session_secret');
        $email = mb_strtolower(trim($credentials['email']));

        if (strlen($secret) < 32) {
            return back()
                ->withErrors(['email' => 'Sign-in is temporarily unavailable. Please contact the administrator.'])
                ->onlyInput('email');
        }

        try {
            $sharedSchema = DB::connection()->getDriverName() === 'pgsql' ? 'public.' : '';
            $user = DB::table($sharedSchema . 'app_users')
                ->whereRaw('LOWER(BTRIM(email)) = ?', [$email])
                ->where('status', 'active')
                ->first(['id', 'email', 'full_name', 'password_hash']);

            $hash = is_string($user?->password_hash) ? $user->password_hash : '';
            $validHash = preg_match('/^\$2[aby]\$\d{2}\$[.\/A-Za-z0-9]{53}$/', $hash) === 1;
            if (!$user || !$validHash || !Hash::check($credentials['password'], $hash)) {
                return back()
                    ->withErrors(['email' => 'The supplied credentials are incorrect or this account is unavailable.'])
                    ->onlyInput('email');
            }

            $memberships = DB::table($sharedSchema . 'organization_memberships as om')
                ->join($sharedSchema . 'organizations as o', 'o.id', '=', 'om.organization_id')
                ->where('om.user_id', $user->id)
                ->where('om.status', 'active')
                ->where('o.status', 'active')
                ->select([
                    'om.id as membership_id',
                    'om.organization_id',
                    'o.name as organization_name',
                    'o.slug as organization_slug',
                ])
                ->orderBy('om.created_at')
                ->get();

            if ($memberships->count() !== 1) {
                return back()
                    ->withErrors(['email' => 'The account does not have exactly one active organization membership. Contact the administrator.'])
                    ->onlyInput('email');
            }

            $membership = $memberships->first();
            $roleKeys = DB::table($sharedSchema . 'membership_roles as mr')
                ->join($sharedSchema . 'roles as r', function ($join) {
                    $join->on('r.id', '=', 'mr.role_id')
                        ->on('r.organization_id', '=', 'mr.organization_id');
                })
                ->where('mr.organization_id', $membership->organization_id)
                ->where('mr.membership_id', $membership->membership_id)
                ->pluck('r.role_key')
                ->all();

            $isOwner = in_array('owner', $roleKeys, true) || in_array('super_admin', $roleKeys, true);
            $isAdmin = in_array('admin', $roleKeys, true);
            if (!$isOwner && !$isAdmin) {
                return back()
                    ->withErrors(['email' => 'This account is not authorized for the PFRE workspace.'])
                    ->onlyInput('email');
            }

            DB::table($sharedSchema . 'app_users')
                ->where('id', $user->id)
                ->update([
                    'last_login_at' => now(),
                    'updated_at' => now(),
                ]);
        } catch (\Throwable $exception) {
            report($exception);

            return back()
                ->withErrors(['email' => 'Sign-in is temporarily unavailable. Please contact the administrator.'])
                ->onlyInput('email');
        }

        // This claim is retained only for compatibility with the shared cookie
        // verifier. ResolveWebsiteTenant reloads roles and permissions from PostgreSQL.
        $payload = [
            'email' => $email,
            'role' => $isOwner ? 'owner' : 'admin',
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

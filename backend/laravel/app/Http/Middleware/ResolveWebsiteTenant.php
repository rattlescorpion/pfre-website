<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Auth\WebsiteTenantPrincipal;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

final class ResolveWebsiteTenant
{
    public const COOKIE_NAME = '__Host-pfre_session';

    public function handle(Request $request, Closure $next): Response
    {
        $secret = (string) (config('app.session_secret') ?: env('SESSION_SECRET', ''));
        if (strlen($secret) < 32) {
            return new JsonResponse(['success' => false, 'error' => 'SESSION_CONFIGURATION_ERROR'], 503);
        }

        $session = $this->verifiedSession($request, $secret);
        if ($session === null) {
            return $this->unauthorized($request);
        }

        // The shared PFRE identity tables live in public on PostgreSQL.
        // Keep SQLite feature tests and local lightweight environments portable.
        $sharedSchema = DB::connection()->getDriverName() === 'pgsql' ? 'public.' : '';

        $memberships = DB::table($sharedSchema . 'app_users as au')
            ->join($sharedSchema . 'organization_memberships as om', 'om.user_id', '=', 'au.id')
            ->join($sharedSchema . 'organizations as o', 'o.id', '=', 'om.organization_id')
            ->whereRaw('LOWER(au.email) = ?', [$session['email']])
            ->where('au.status', '=', 'active')
            ->where('om.status', '=', 'active')
            ->where('o.status', '=', 'active')
            ->select([
                'au.id as user_id',
                'au.email',
                'au.full_name',
                'om.id as membership_id',
                'om.organization_id',
                'o.name as organization_name',
                'o.slug as organization_slug',
            ])
            ->orderBy('om.created_at')
            ->get();

        if ($memberships->isEmpty()) {
            return $this->isApiRequest($request)
                ? new JsonResponse(['success' => false, 'error' => 'ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED'], 403)
                : redirect()->route('login')->withErrors(['email' => 'This account does not have an active organization membership.']);
        }

        if ($memberships->count() !== 1) {
            return $this->isApiRequest($request)
                ? new JsonResponse(['success' => false, 'error' => 'ORGANIZATION_SELECTION_REQUIRED'], 409)
                : redirect()->route('login')->withErrors(['email' => 'This account belongs to more than one organization. Organization selection must be configured before continuing.']);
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

        $permissions = DB::table($sharedSchema . 'membership_roles as mr')
            ->join($sharedSchema . 'role_permissions as rp', 'rp.role_id', '=', 'mr.role_id')
            ->join($sharedSchema . 'permissions as p', 'p.id', '=', 'rp.permission_id')
            ->where('mr.organization_id', $membership->organization_id)
            ->where('mr.membership_id', $membership->membership_id)
            ->where(function ($query) use ($membership, $sharedSchema) {
                $query->whereNull('p.module_key')
                    ->orWhereExists(function ($subquery) use ($membership, $sharedSchema) {
                        $subquery->selectRaw('1')
                            ->from($sharedSchema . 'organization_modules as omod')
                            ->join($sharedSchema . 'platform_modules as pm', 'pm.id', '=', 'omod.module_id')
                            ->whereColumn('omod.organization_id', 'mr.organization_id')
                            ->where('omod.organization_id', $membership->organization_id)
                            ->where('omod.is_enabled', true)
                            ->where('pm.is_active', true)
                            ->whereColumn('pm.module_key', 'p.module_key');
                    });
            })
            ->distinct()
            ->pluck('p.permission_key')
            ->all();

        $uniqueRoles = array_values(array_unique($roleKeys));
        if (array_intersect($uniqueRoles, ['owner', 'admin', 'super_admin']) === []) {
            return $this->isApiRequest($request)
                ? new JsonResponse(['success' => false, 'error' => 'AUTHORIZED_ORGANIZATION_ROLE_REQUIRED'], 403)
                : redirect()->route('login')->withErrors(['email' => 'Your organization role does not permit access to this workspace.']);
        }

        $roleKeys = $uniqueRoles;
        $request->attributes->set('website_tenant', [
            'user_id' => (string) $membership->user_id,
            'email' => (string) $membership->email,
            'name' => (string) $membership->full_name,
            'membership_id' => (string) $membership->membership_id,
            'organization_id' => (string) $membership->organization_id,
            'organization_name' => (string) $membership->organization_name,
            'organization_slug' => (string) $membership->organization_slug,
            'role_keys' => array_values(array_unique($roleKeys)),
            'permissions' => array_values(array_unique($permissions)),
        ]);

        $principal = new WebsiteTenantPrincipal([
            'id' => (string) $membership->user_id,
            'email' => (string) $membership->email,
            'name' => (string) $membership->full_name,
            'membership_id' => (string) $membership->membership_id,
            'organization_id' => (string) $membership->organization_id,
            'organization_name' => (string) $membership->organization_name,
            'organization_slug' => (string) $membership->organization_slug,
        ], array_values(array_unique($roleKeys)), array_values(array_unique($permissions)));

        // Laravel FormRequests/controllers may use request->user() without
        // authenticating against the imported legacy users table.
        $request->setUserResolver(static fn ($guard = null) => $principal);
        Auth::setUser($principal);

        return $next($request);
    }

    private function unauthorized(Request $request): Response
    {
        return $this->isApiRequest($request)
            ? new JsonResponse(['success' => false, 'error' => 'AUTHENTICATION_REQUIRED'], 401)
            : redirect()->guest(route('login'));
    }

    private function isApiRequest(Request $request): bool
    {
        return $request->expectsJson() || $request->is('api/*');
    }

    /**
     * Verify the exact signed-cookie contract used by the root PFRE website.
     * Authorization is resolved from the database, never from cookie role claims.
     *
     * @return array{email:string}|null
     */
    private function verifiedSession(Request $request, string $secret): ?array
    {

        $token = (string) $request->cookies->get(self::COOKIE_NAME, '');
        $parts = explode('.', $token);
        if (count($parts) !== 2 || $parts[0] === '' || $parts[1] === '') {
            return null;
        }

        [$encodedPayload, $suppliedSignature] = $parts;
        $expectedSignature = rtrim(strtr(base64_encode(hash_hmac('sha256', $encodedPayload, $secret, true)), '+/', '-_'), '=');
        $expectedBase64Url = $expectedSignature;
        if (!hash_equals($expectedBase64Url, $suppliedSignature)) {
            return null;
        }

        $payload = base64_decode(strtr($encodedPayload, '-_', '+/'), true);
        if ($payload === false) {
            return null;
        }

        $session = json_decode($payload, true);
        if (
            !is_array($session)
            || !is_string($session['email'] ?? null)
            || trim($session['email']) === ''
            || (!is_int($session['exp'] ?? null) && !is_float($session['exp'] ?? null))
            || !is_finite((float) $session['exp'])
            || $session['exp'] <= time()
            || !in_array($session['role'] ?? null, ['owner', 'admin'], true)
        ) {
            return null;
        }

        return ['email' => mb_strtolower(trim($session['email']))];
    }
}

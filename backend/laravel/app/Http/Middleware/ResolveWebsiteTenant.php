<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

final class ResolveWebsiteTenant
{
    public const COOKIE_NAME = '__Host-pfre_session';

    public function handle(Request $request, Closure $next): Response
    {
        $session = $this->verifiedSession($request);
        if ($session === null) {
            return new JsonResponse(['success' => false, 'error' => 'AUTHENTICATION_REQUIRED'], 401);
        }

        $memberships = DB::table('app_users as au')
            ->join('organization_memberships as om', 'om.user_id', '=', 'au.id')
            ->join('organizations as o', 'o.id', '=', 'om.organization_id')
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
            return new JsonResponse(['success' => false, 'error' => 'ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED'], 403);
        }

        if ($memberships->count() !== 1) {
            return new JsonResponse(['success' => false, 'error' => 'ORGANIZATION_SELECTION_REQUIRED'], 409);
        }

        $membership = $memberships->first();
        $roleKeys = DB::table('membership_roles as mr')
            ->join('roles as r', function ($join) {
                $join->on('r.id', '=', 'mr.role_id')
                    ->on('r.organization_id', '=', 'mr.organization_id');
            })
            ->where('mr.organization_id', $membership->organization_id)
            ->where('mr.membership_id', $membership->membership_id)
            ->pluck('r.role_key')
            ->all();

        $permissions = DB::table('membership_roles as mr')
            ->join('role_permissions as rp', 'rp.role_id', '=', 'mr.role_id')
            ->join('permissions as p', 'p.id', '=', 'rp.permission_id')
            ->where('mr.organization_id', $membership->organization_id)
            ->where('mr.membership_id', $membership->membership_id)
            ->where(function ($query) use ($membership) {
                $query->whereNull('p.module_key')
                    ->orWhereExists(function ($subquery) use ($membership) {
                        $subquery->selectRaw('1')
                            ->from('organization_modules as omod')
                            ->join('platform_modules as pm', 'pm.id', '=', 'omod.module_id')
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

        return $next($request);
    }

    /**
     * Verify the exact signed-cookie contract used by the root PFRE website.
     * Authorization is resolved from the database, never from cookie role claims.
     *
     * @return array{email:string}|null
     */
    private function verifiedSession(Request $request): ?array
    {
        $secret = (string) config('app.session_secret', env('SESSION_SECRET', ''));
        if (strlen($secret) < 32) {
            return null;
        }

        $token = (string) $request->cookies->get(self::COOKIE_NAME, '');
        $parts = explode('.', $token);
        if (count($parts) !== 2 || $parts[0] === '' || $parts[1] === '') {
            return null;
        }

        [$encodedPayload, $suppliedSignature] = $parts;
        $expectedSignature = hash_hmac('sha256', $encodedPayload, $secret);
        $expectedBase64Url = rtrim(strtr(base64_encode(hex2bin($expectedSignature)), '+/', '-_'), '=');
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
            || !is_numeric($session['exp'] ?? null)
            || (int) $session['exp'] <= time()
            || !in_array($session['role'] ?? null, ['owner', 'admin'], true)
        ) {
            return null;
        }

        return ['email' => mb_strtolower(trim($session['email']))];
    }
}

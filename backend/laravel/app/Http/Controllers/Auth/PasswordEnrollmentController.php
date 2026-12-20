<?php

declare(strict_types=1);

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\View\View;
use Throwable;

final class PasswordEnrollmentController extends Controller
{
    private const TOKEN_MINUTES = 30;

    public function create(): View
    {
        return view('auth.password-enrollment');
    }

    public function sendLink(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email', 'max:254'],
        ]);

        $email = mb_strtolower(trim($validated['email']));
        $user = DB::table('app_users')
            ->whereRaw('LOWER(BTRIM(email)) = ?', [$email])
            ->where('status', 'active')
            ->first(['id', 'email', 'password_hash']);

        if ($user && empty($user->password_hash)) {
            $mailer = (string) config('mail.default');
            $fromAddress = (string) config('mail.from.address');
            $appUrl = (string) config('app.url');
            $resendApiKey = (string) config('services.resend.api_key');
            $resendEndpoint = (string) config('services.resend.endpoint');

            $mailReady = $resendApiKey !== ''
                && str_starts_with($resendEndpoint, 'https://')
                && $fromAddress !== ''
                && !str_ends_with(mb_strtolower($fromAddress), '@example.com')
                && str_starts_with($appUrl, 'https://');

            if ($mailReady) {
                $token = Str::random(64);
                $tokenHash = hash('sha256', $token);
                $expiresAt = now()->addMinutes(self::TOKEN_MINUTES);

                try {
                    DB::table('app_user_password_setup_tokens')
                        ->where('user_id', $user->id)
                        ->delete();

                    DB::table('app_user_password_setup_tokens')->insert([
                        'user_id' => $user->id,
                        'token_hash' => $tokenHash,
                        'expires_at' => $expiresAt,
                        'created_at' => now(),
                    ]);

                    $setupUrl = route('password-enrollment.form', ['token' => $token]);

                    $response = Http::withToken($resendApiKey)
                        ->acceptJson()
                        ->asJson()
                        ->timeout(15)
                        ->post($resendEndpoint, [
                            'from' => (string) config('mail.from.name') . ' <' . $fromAddress . '>',
                            'to' => [(string) $user->email],
                            'subject' => 'Set up your PFRE account password',
                            'text' => "A password enrollment was requested for your PFRE account.\\n\\n"
                                . 'Use this one-time link within ' . self::TOKEN_MINUTES . " minutes:\\n"
                                . $setupUrl . "\\n\\n"
                                . 'If you did not request this, you can ignore this email. The link will expire automatically.',
                        ]);

                    $response->throw();

                    if (!$response->json('id')) {
                        throw new \\RuntimeException('Resend returned no message identifier for the password enrollment email.');
                    }
                } catch (Throwable $exception) {
                    DB::table('app_user_password_setup_tokens')
                        ->where('user_id', $user->id)
                        ->where('token_hash', $tokenHash)
                        ->delete();

                    report($exception);
                }
            }
        }

        return back()->with(
            'status',
            'If an eligible PFRE account exists for that email address, a one-time setup link will be sent. Please check the registered inbox.'
        );
    }

    public function show(string $token): View|RedirectResponse|Response
    {
        if (!preg_match('/^[A-Za-z0-9]{64}$/', $token)) {
            return redirect()->route('password-enrollment.expired');
        }

        $record = DB::table('app_user_password_setup_tokens as t')
            ->join('app_users as u', 'u.id', '=', 't.user_id')
            ->where('t.token_hash', hash('sha256', $token))
            ->where('t.expires_at', '>', now())
            ->where('u.status', 'active')
            ->where(function ($query) {
                $query->whereNull('u.password_hash')->orWhere('u.password_hash', '');
            })
            ->first(['u.email']);

        if (!$record) {
            return redirect()->route('password-enrollment.expired');
        }

        return response()->view('auth.password-enrollment-set', [
            'token' => $token,
            'email' => $this->maskEmail((string) $record->email),
        ])->header('Cache-Control', 'no-store, max-age=0')
          ->header('Referrer-Policy', 'no-referrer')
          ->header('X-Robots-Tag', 'noindex, nofollow');
    }

    public function store(Request $request, string $token): RedirectResponse
    {
        $validated = $request->validate([
            'password' => ['required', 'string', 'min:12', 'max:128', 'confirmed'],
        ]);

        if (!preg_match('/^[A-Za-z0-9]{64}$/', $token)) {
            return redirect()->route('password-enrollment.expired');
        }

        $tokenHash = hash('sha256', $token);

        $completed = DB::transaction(function () use ($tokenHash, $validated): bool {
            $setup = DB::table('app_user_password_setup_tokens')
                ->where('token_hash', $tokenHash)
                ->where('expires_at', '>', now())
                ->lockForUpdate()
                ->first();

            if (!$setup) {
                return false;
            }

            $user = DB::table('app_users')
                ->where('id', $setup->user_id)
                ->where('status', 'active')
                ->lockForUpdate()
                ->first(['id', 'password_hash']);

            if (!$user || !empty($user->password_hash)) {
                DB::table('app_user_password_setup_tokens')
                    ->where('user_id', $setup->user_id)
                    ->delete();

                return false;
            }

            DB::table('app_users')
                ->where('id', $user->id)
                ->update([
                    'password_hash' => Hash::make($validated['password']),
                    'updated_at' => now(),
                ]);

            DB::table('app_user_password_setup_tokens')
                ->where('user_id', $user->id)
                ->delete();

            return true;
        });

        if (!$completed) {
            return redirect()->route('password-enrollment.expired');
        }

        return redirect()->route('login')->with(
            'status',
            'Your password has been set. The existing sign-in method remains active until the authentication cutover is completed.'
        );
    }

    public function expired(): View
    {
        return view('auth.password-enrollment-expired');
    }

    private function maskEmail(string $email): string
    {
        [$local, $domain] = array_pad(explode('@', $email, 2), 2, '');
        if ($local === '' || $domain === '') {
            return 'registered email address';
        }

        $visible = mb_substr($local, 0, 1);
        return $visible . str_repeat('*', max(2, mb_strlen($local) - 1)) . '@' . $domain;
    }
}

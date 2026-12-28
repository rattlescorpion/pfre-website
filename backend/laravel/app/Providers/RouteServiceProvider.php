<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Foundation\Support\Providers\RouteServiceProvider as ServiceProvider;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;

class RouteServiceProvider extends ServiceProvider
{
    /**
     * The path to your application's "home" route.
     *
     * Typically, users are redirected here after authentication.
     *
     * @var string
     */
    public const HOME = '/dashboard';

    /**
     * Define your route model bindings, pattern filters, and other route configuration.
     */
    public function boot(): void
    {
        RateLimiter::for('api', function (Request $request) {
            return Limit::perMinute(60)->by($request->user()?->id ?: $request->ip());
        });

        // Apply independent source-IP and normalized-email limits to public
        // password enrollment requests. Hash the email in the limiter key so
        // raw addresses are not stored in the cache key.
        RateLimiter::for('password-enrollment-send', function (Request $request) {
            $email = mb_strtolower(trim((string) $request->input('email', '')));

            return [
                Limit::perMinutes(10, 3)->by('ip:' . $request->ip()),
                Limit::perMinutes(10, 3)->by('email:' . hash('sha256', $email)),
            ];
        });

        $this->routes(function () {
            Route::middleware('api')
                ->prefix('api')
                ->group(base_path('routes/api.php'));

            Route::middleware('web')
                ->group(base_path('routes/web.php'));
        });
    }
}

<?php

namespace App\Http\Middleware;

use Illuminate\Cookie\Middleware\EncryptCookies as Middleware;

class EncryptCookies extends Middleware
{
    /**
     * The names of the cookies that should not be encrypted.
     *
     * @var array<int, string>
     */
    protected $except = [
        // Signed by the PFRE website with SESSION_SECRET, not Laravel APP_KEY.
        ResolveWebsiteTenant::COOKIE_NAME,
    ];
}

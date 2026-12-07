<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <meta name="theme-color" content="#1155CC">
    <title>Sign in | Omni 360°</title>
    <link rel="preconnect" href="https://fonts.bunny.net">
    <link href="https://fonts.bunny.net/css?family=montserrat:400,500,600,700,800" rel="stylesheet">
    @vite(['resources/css/app.css'])
    <style>
        *{box-sizing:border-box}
        body{margin:0;min-height:100vh;display:grid;place-items:center;padding:28px 16px;background:linear-gradient(145deg,#f3f7ff 0%,#f8fafc 54%,#eef4ff 100%);color:#172033;font-family:Montserrat,Inter,system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased}
        .login-shell{width:100%;max-width:440px}
        .login-brand{text-align:center;margin-bottom:22px}
        .brand-main{font-size:20px;line-height:1.2;font-weight:800;letter-spacing:-.045em;color:#1155cc}
        .brand-sub{margin-top:5px;font-size:10px;font-weight:700;letter-spacing:.28em;color:#64748b}
        .login-card{padding:34px;border:1px solid #e3eaf5;border-radius:18px;background:#fff;box-shadow:0 18px 55px #183b7014}
        h1{margin:0;text-align:center;font-size:25px;line-height:1.3;font-weight:800;letter-spacing:-.04em;color:#172033}
        .intro{margin:9px 0 26px;text-align:center;font-size:13px;line-height:1.7;color:#64748b}
        .alert{margin-bottom:20px;padding:13px 14px;border:1px solid #fecaca;border-radius:9px;background:#fff1f2;color:#b42318;font-size:12px;line-height:1.6}
        .field{margin-top:17px}
        label.field-label{display:block;margin-bottom:7px;font-size:12px;font-weight:700;color:#344054}
        input[type=email],input[type=password]{display:block;width:100%;height:48px;padding:0 13px;border:1px solid #d5ddea;border-radius:9px;background:#fff;color:#172033;font:500 13px Montserrat,system-ui,sans-serif;outline:none;transition:border .15s,box-shadow .15s}
        input[type=email]:focus,input[type=password]:focus{border-color:#1155cc;box-shadow:0 0 0 3px #1155cc1c}
        .remember{display:flex;align-items:center;gap:9px;min-height:44px;margin-top:12px;color:#59677d;font-size:12px}
        .remember input{width:16px;height:16px;accent-color:#1155cc}
        .submit{display:flex;width:100%;min-height:48px;align-items:center;justify-content:center;margin-top:13px;border:0;border-radius:9px;background:#1155cc;color:#fff;font:700 13px Montserrat,system-ui,sans-serif;cursor:pointer;box-shadow:0 6px 15px #1155cc2b;transition:background .15s,transform .15s}
        .submit:hover{background:#0b3f9c;transform:translateY(-1px)}
        .submit:focus-visible{outline:3px solid #93b4ff;outline-offset:3px}
        .access-note{margin:22px 0 0;padding-top:18px;border-top:1px solid #edf0f5;text-align:center;color:#7b8798;font-size:11px;line-height:1.7}
        .copyright{margin-top:19px;text-align:center;color:#8792a2;font-size:10px}
        @media(max-width:420px){.login-card{padding:26px 21px;border-radius:15px}h1{font-size:23px}}
    </style>
</head>
<body>
    <main class="login-shell">
        <header class="login-brand">
            <div class="brand-main">OMNI 360°</div>
            <div class="brand-sub">PROPERTY FINDER REAL ESTATE</div>
        </header>
        <section class="login-card" aria-labelledby="login-title">
            <h1 id="login-title">Welcome back</h1>
            <p class="intro">Sign in to Omni 360° for your Property Finder Real Estate workspace.</p>
            @if (session('status'))
                <div role="status" aria-live="polite" class="alert" style="border-color:#bbf7d0;background:#f0fdf4;color:#166534">{{ session('status') }}</div>
            @endif
            @if ($errors->any())
                <div role="alert" aria-live="assertive" class="alert">{{ $errors->first() }}</div>
            @endif
            <form method="POST" action="{{ route('login.store') }}">
                @csrf
                <div class="field">
                    <label for="email" class="field-label">Email address</label>
                    <input id="email" name="email" type="email" value="{{ old('email') }}" required autofocus autocomplete="username">
                </div>
                <div class="field">
                    <label for="password" class="field-label">Password</label>
                    <input id="password" name="password" type="password" required autocomplete="current-password">
                </div>
                <button type="submit" class="submit">Sign in to workspace <span aria-hidden="true">&nbsp;→</span></button>
            </form>
            <p class="access-note">Secure sign-in for your Omni 360° workspace. Sessions expire after 12 hours.</p>
        </section>
        <p class="copyright">&copy; {{ date('Y') }} Property Finder Real Estate. All rights reserved.</p>
    </main>
</body>
</html>

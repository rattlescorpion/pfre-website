<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>Sign in | PFRE Omni</title>
    <style>
        *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f3f6fb;color:#172033;font-family:Arial,sans-serif;padding:24px}
        .panel{width:100%;max-width:420px;background:#fff;border:1px solid #e4eaf2;border-radius:16px;padding:32px;box-shadow:0 16px 40px rgba(15,35,70,.08)}
        h1{margin:0 0 8px;font-size:26px}.muted{color:#64748b;margin:0 0 26px}
        label{display:block;font-size:14px;font-weight:600;margin:16px 0 7px}
        input[type=email],input[type=password]{width:100%;padding:12px;border:1px solid #cbd5e1;border-radius:8px;font-size:16px}
        input:focus{outline:2px solid #1155cc;outline-offset:1px}
        .remember{display:flex;align-items:center;gap:8px;margin:18px 0}
        button{width:100%;border:0;border-radius:8px;background:#1155cc;color:white;padding:13px;font-size:16px;font-weight:700;cursor:pointer}
        .error{color:#b42318;font-size:13px;margin-top:6px}.alert{background:#fff1f0;border:1px solid #fecdca;color:#b42318;padding:10px;border-radius:8px;margin-bottom:14px}
        .brand{font-size:13px;letter-spacing:.12em;font-weight:800;color:#1155cc;margin-bottom:24px}
    </style>
</head>
<body>
    <main class="panel">
        <div class="brand">PROPERTY FINDER REAL ESTATE</div>
        <h1>Sign in to PFRE Omni</h1>
        <p class="muted">Use your administrator-provisioned account to continue.</p>

        @if ($errors->any())
            <div class="alert" role="alert">Please check your sign-in details and try again.</div>
        @endif

        <form method="POST" action="{{ route('login.store') }}">
            @csrf
            <label for="email">Email address</label>
            <input id="email" name="email" type="email" value="{{ old('email') }}" autocomplete="username" required autofocus>
            @error('email') <p class="error">{{ $message }}</p> @enderror

            <label for="password">Password</label>
            <input id="password" name="password" type="password" autocomplete="current-password" required>
            @error('password') <p class="error">{{ $message }}</p> @enderror

            <label class="remember"><input type="checkbox" name="remember" value="1"> Remember me</label>
            <button type="submit">Sign in</button>
        </form>
    </main>
</body>
</html>

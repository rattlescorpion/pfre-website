<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>Sign in | PFRE-Omni</title>
    @vite(['resources/css/app.css'])
</head>
<body class="font-sans min-h-screen bg-slate-100 text-slate-900 flex items-center justify-center px-4 py-10">
    <main class="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <div class="mb-8 text-center">
            <p class="text-sm font-semibold tracking-[0.2em] text-primary-600">PROPERTY FINDER REAL ESTATE</p>
            <h1 class="mt-3 text-2xl font-bold">PFRE-Omni</h1>
            <p class="mt-2 text-sm text-slate-500">Sign in to your workspace</p>
        </div>

        @if ($errors->any())
            <div role="alert" class="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {{ $errors->first() }}
            </div>
        @endif

        <form method="POST" action="{{ route('login.store') }}" class="space-y-5">
            @csrf
            <div>
                <label for="email" class="mb-1 block text-sm font-medium">Email address</label>
                <input id="email" name="email" type="email" value="{{ old('email') }}" required autofocus autocomplete="username"
                       class="w-full rounded-lg border border-slate-300 px-3 py-2.5 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-100">
            </div>

            <div>
                <label for="password" class="mb-1 block text-sm font-medium">Password</label>
                <input id="password" name="password" type="password" required autocomplete="current-password"
                       class="w-full rounded-lg border border-slate-300 px-3 py-2.5 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100">
            </div>

            <label class="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" name="remember" value="1" class="rounded border-slate-300">
                Remember me on this device
            </label>

            <button type="submit" class="w-full rounded-lg bg-primary-600 px-4 py-3 font-semibold text-white hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2">
                Sign in
            </button>
        </form>

        <p class="mt-6 text-center text-xs text-slate-500">
            Access is provisioned by your PFRE administrator. Public registration is disabled.
        </p>
    </main>
</body>
</html>

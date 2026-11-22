<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>Sign in | Property Finder Real Estate</title>
    <link rel="preconnect" href="https://fonts.bunny.net">
    <link href="https://fonts.bunny.net/css?family=montserrat:400,500,600,700,800" rel="stylesheet" />
    @vite(['resources/css/app.css'])
</head>
<body class="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-10 font-sans text-gray-900 dark:bg-gray-900 dark:text-gray-100">
    <main class="w-full max-w-md">
        <section class="pfre-card p-6 sm:p-8">
            <header class="mb-8 text-center">
                <p class="text-lg font-extrabold tracking-tight text-primary-700 dark:text-primary-400">PROPERTY FINDER</p>
                <p class="mt-0.5 text-xs font-semibold tracking-[0.28em] text-gray-500 dark:text-gray-400">REAL ESTATE</p>
                <h1 class="mt-6 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">Welcome back</h1>
                <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Sign in to your PFRE workspace.</p>
            </header>

            @if ($errors->any())
                <div role="alert" aria-live="assertive" class="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-900/20 dark:text-red-300">
                    {{ $errors->first() }}
                </div>
            @endif

            <form method="POST" action="{{ route('login.store') }}" class="space-y-5">
                @csrf
                <div>
                    <label for="email" class="pfre-form-label">Email address</label>
                    <input id="email" name="email" type="email" value="{{ old('email') }}" required autofocus autocomplete="username" class="pfre-form-control">
                </div>
                <div>
                    <label for="password" class="pfre-form-label">Password</label>
                    <input id="password" name="password" type="password" required autocomplete="current-password" class="pfre-form-control">
                </div>
                <label class="flex min-h-11 items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                    <input type="checkbox" name="remember" value="1" class="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500">
                    Remember me on this device
                </label>
                <button type="submit" class="pfre-btn-primary w-full">Sign in</button>
            </form>
            <p class="mt-6 text-center text-xs leading-5 text-gray-500 dark:text-gray-400">
                Access is provisioned by your PFRE administrator. Public registration is disabled.
            </p>
        </section>
        <p class="mt-5 text-center text-xs text-gray-500 dark:text-gray-400">&copy; {{ date('Y') }} Property Finder Real Estate</p>
    </main>
</body>
</html>
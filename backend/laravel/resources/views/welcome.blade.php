<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#1155CC">
    <title>PFRE Operations | Property Finder Real Estate</title>
    <meta name="description" content="Property Finder Real Estate operations workspace. Sign in to manage CRM, property inventory and team operations.">
    <link rel="preconnect" href="https://fonts.bunny.net">
    <link href="https://fonts.bunny.net/css?family=montserrat:400,500,600,700,800" rel="stylesheet" />
    @vite(['resources/css/app.css'])
</head>
<body class="min-h-screen bg-gray-50 font-sans text-gray-900 dark:bg-gray-900 dark:text-gray-100">
    <header class="border-b border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
        <div class="mx-auto flex min-h-20 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <a href="{{ route('home') }}" class="flex min-w-0 flex-col leading-tight" aria-label="Property Finder Real Estate home">
                <span class="truncate text-lg font-extrabold tracking-tight text-primary-700 dark:text-primary-400">PROPERTY FINDER</span>
                <span class="text-xs font-semibold tracking-[0.22em] text-gray-500 dark:text-gray-400">REAL ESTATE</span>
            </a>
            @auth
                <a href="{{ route('dashboard') }}" class="pfre-btn-primary">Open workspace</a>
            @else
                <a href="{{ route('login') }}" class="pfre-btn-primary">Sign in</a>
            @endauth
        </div>
    </header>
    <main class="mx-auto flex min-h-[calc(100vh-10rem)] max-w-7xl items-center px-4 py-14 sm:px-6 lg:px-8">
        <div class="grid w-full items-center gap-12 lg:grid-cols-[1.1fr_0.9fr]">
            <section class="max-w-2xl">
                <p class="pfre-page-eyebrow">PROPERTY FINDER REAL ESTATE · OPERATIONS</p>
                <h1 class="mt-4 text-4xl font-extrabold leading-tight tracking-tight text-gray-950 dark:text-white sm:text-5xl">Your property business, connected.</h1>
                <p class="mt-5 max-w-xl text-base leading-7 text-gray-600 dark:text-gray-300">A unified workspace for customer relationships, property inventory and team operations — built around the way your business works.</p>
                <div class="mt-8 flex flex-col gap-3 sm:flex-row">
                    @auth
                        <a href="{{ route('dashboard') }}" class="pfre-btn-primary">Go to dashboard</a>
                    @else
                        <a href="{{ route('login') }}" class="pfre-btn-primary">Sign in to continue</a>
                    @endauth
                </div>
            </section>
            <section class="grid gap-4 sm:grid-cols-2" aria-label="Workspace modules">
                <article class="pfre-card p-5">
                    <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300" aria-hidden="true">01</span>
                    <h2 class="mt-4 text-base font-bold text-gray-900 dark:text-white">Customer relationships</h2>
                    <p class="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">Capture enquiries and maintain organized lead records.</p>
                </article>
                <article class="pfre-card p-5">
                    <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300" aria-hidden="true">02</span>
                    <h2 class="mt-4 text-base font-bold text-gray-900 dark:text-white">Property inventory</h2>
                    <p class="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">Manage property records and verified listing details.</p>
                </article>
                <article class="pfre-card p-5 sm:col-span-2">
                    <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300" aria-hidden="true">03</span>
                    <h2 class="mt-4 text-base font-bold text-gray-900 dark:text-white">Team operations</h2>
                    <p class="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">Keep employee information and operational workflows in one workspace.</p>
                </article>
            </section>
        </div>
    </main>
    <footer class="border-t border-gray-200 bg-white px-4 py-5 text-center text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
        &copy; {{ date('Y') }} Property Finder Real Estate. All rights reserved.
    </footer>
</body>
</html>
@extends('layouts.app')

@section('title', 'PFRE Password Enrollment')

@section('content')
<div class="mx-auto flex min-h-[65vh] max-w-5xl items-center justify-center py-8 sm:py-12">
    <div class="grid w-full overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-700 dark:bg-gray-800 lg:grid-cols-5">
        <aside class="relative flex flex-col justify-between overflow-hidden bg-primary-700 p-7 text-white sm:p-9 lg:col-span-2">
            <div class="absolute -right-16 -top-16 h-56 w-56 rounded-full border-[28px] border-white/10"></div>
            <div class="relative">
                <p class="text-xs font-bold uppercase tracking-[0.2em] text-blue-100">Property Finder Real Estate</p>
                <div class="mt-10 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/25 bg-white/10 text-2xl font-extrabold">P</div>
                <h1 class="mt-6 text-2xl font-extrabold tracking-tight sm:text-3xl">Secure your workspace access.</h1>
                <p class="mt-3 text-sm leading-6 text-blue-100">Set up your PFRE account password using a private, one-time email link.</p>
            </div>
            <p class="relative mt-12 text-xs text-blue-100">OMNI 360° · Secure account enrollment</p>
        </aside>

        <div class="p-6 sm:p-9 lg:col-span-3">
            <p class="text-sm font-semibold text-primary-600 dark:text-primary-400">ACCOUNT SECURITY</p>
            <h2 class="mt-2 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">Password enrollment</h2>
            <p class="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">Enter the email address registered to your PFRE account. If your account is eligible for first-time password setup, we’ll send a one-time link.</p>

            @if (session('status'))
                <div role="status" class="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-5 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">{{ session('status') }}</div>
            @endif

            <form method="POST" action="{{ route('password-enrollment.send') }}" class="mt-7 space-y-5">
                @csrf
                <div>
                    <label for="email" class="pfre-form-label">Registered email address</label>
                    <input id="email" name="email" type="email" maxlength="254" autocomplete="email" inputmode="email" required autofocus value="{{ old('email') }}" placeholder="name@example.com" aria-describedby="email-help @error('email') email-error @enderror" class="pfre-form-control min-h-12 @error('email') border-red-500 focus:border-red-500 focus:ring-red-100 @enderror">
                    <p id="email-help" class="mt-2 text-xs text-gray-500 dark:text-gray-400">Use the email address associated with your PFRE login.</p>
                    @error('email')
                        <p id="email-error" role="alert" class="mt-2 text-sm font-medium text-red-600 dark:text-red-400">{{ $message }}</p>
                    @enderror
                </div>
                <button type="submit" class="pfre-btn-primary w-full">Send password setup link <span class="ml-2" aria-hidden="true">→</span></button>
            </form>

            <div class="mt-7 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-900/50">
                <p class="text-sm font-semibold text-gray-800 dark:text-gray-200">A safer setup process</p>
                <ul class="mt-3 space-y-2 text-xs leading-5 text-gray-600 dark:text-gray-400">
                    <li class="flex gap-2"><span class="font-bold text-emerald-600" aria-hidden="true">✓</span><span>The setup link is sent only to the registered account email.</span></li>
                    <li class="flex gap-2"><span class="font-bold text-emerald-600" aria-hidden="true">✓</span><span>The link can be used once and expires after 30 minutes.</span></li>
                    <li class="flex gap-2"><span class="font-bold text-emerald-600" aria-hidden="true">✓</span><span>Never share the setup link or your password with anyone.</span></li>
                </ul>
            </div>
            <p class="mt-6 text-center text-sm text-gray-600 dark:text-gray-400">Already enrolled? <a href="{{ route('login') }}" class="font-semibold text-primary-700 underline-offset-4 hover:underline dark:text-primary-400">Return to sign in</a></p>
        </div>
    </div>
</div>
@endsection

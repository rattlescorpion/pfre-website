@extends('layouts.app')

@section('title', 'Set PFRE Password')

@section('content')
<div class="mx-auto flex min-h-[65vh] max-w-3xl items-center justify-center py-8 sm:py-12">
    <div class="w-full max-w-2xl rounded-2xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-700 dark:bg-gray-800 sm:p-9">
        <div class="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-50 text-xl font-extrabold text-primary-700 dark:bg-primary-950 dark:text-primary-300" aria-hidden="true">✓</div>
        <p class="mt-6 text-sm font-bold uppercase tracking-wider text-primary-600 dark:text-primary-400">Secure account setup</p>
        <h1 class="mt-2 text-2xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-3xl">Create your PFRE password</h1>
        <p class="mt-3 text-sm text-gray-600 dark:text-gray-300">Account: <strong class="text-gray-900 dark:text-white">{{ $email }}</strong></p>
        <p class="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">Choose a password with at least 12 characters. This private setup link expires 30 minutes after it was issued and can be used only once.</p>

        <form method="POST" action="{{ route('password-enrollment.store', ['token' => $token]) }}" class="mt-8 space-y-5">
            @csrf
            <div>
                <label for="password" class="pfre-form-label">New password</label>
                <input id="password" name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required autofocus aria-describedby="password-help @error('password') password-error @enderror" placeholder="At least 12 characters" class="pfre-form-control min-h-12 @error('password') border-red-500 @enderror">
                <p id="password-help" class="mt-2 text-xs text-gray-500 dark:text-gray-400">Use a long, unique password that you do not use on another website.</p>
                @error('password') <p id="password-error" role="alert" class="mt-2 text-sm font-medium text-red-600 dark:text-red-400">{{ $message }}</p> @enderror
            </div>
            <div>
                <label for="password_confirmation" class="pfre-form-label">Confirm new password</label>
                <input id="password_confirmation" name="password_confirmation" type="password" minlength="12" maxlength="128" autocomplete="new-password" required class="pfre-form-control min-h-12" placeholder="Enter the same password again">
            </div>
            <button type="submit" class="pfre-btn-primary w-full">Set password securely <span class="ml-2" aria-hidden="true">→</span></button>
        </form>
        <p class="mt-6 text-center text-xs text-gray-500 dark:text-gray-400">Your password is stored as a secure hash. PFRE staff will never need you to disclose it.</p>
    </div>
</div>
@endsection

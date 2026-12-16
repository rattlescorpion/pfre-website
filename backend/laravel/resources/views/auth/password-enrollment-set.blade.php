@extends('layouts.app')

@section('title', 'Set PFRE Password')

@section('content')
<div class="mx-auto max-w-xl px-4 py-10">
    <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 class="text-2xl font-semibold text-slate-900">Set your PFRE password</h1>
        <p class="mt-2 text-sm text-slate-600">Account: <strong>{{ $email }}</strong></p>
        <p class="mt-3 text-sm text-slate-700">Choose a password with at least 12 characters. This one-time link expires after 30 minutes.</p>

        <form method="POST" action="{{ route('password-enrollment.store', ['token' => $token]) }}" class="mt-6 space-y-4">
            @csrf
            <div>
                <label for="password" class="mb-1 block text-sm font-medium text-slate-700">New password</label>
                <input id="password" name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required class="w-full rounded-lg border border-slate-300 px-3 py-3">
                @error('password') <p class="mt-1 text-sm text-red-700">{{ $message }}</p> @enderror
            </div>
            <div>
                <label for="password_confirmation" class="mb-1 block text-sm font-medium text-slate-700">Confirm password</label>
                <input id="password_confirmation" name="password_confirmation" type="password" minlength="12" maxlength="128" autocomplete="new-password" required class="w-full rounded-lg border border-slate-300 px-3 py-3">
            </div>
            <button type="submit" class="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-blue-800">Set password</button>
        </form>
    </div>
</div>
@endsection

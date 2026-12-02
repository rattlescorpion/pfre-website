@extends('layouts.app')

@section('title', 'PFRE Password Enrollment')

@section('content')
<div class="mx-auto max-w-xl px-4 py-10">
    <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 class="text-2xl font-semibold text-slate-900">Password enrollment</h1>
        <p class="mt-2 text-sm text-slate-600">
            Enter the email address registered to your PFRE account. If the account is eligible for first-time password setup, we will send a one-time link.
        </p>

        <form method="POST" action="{{ route('password-enrollment.send') }}" class="mt-6 space-y-4">
            @csrf
            <div>
                <label for="email" class="mb-1 block text-sm font-medium text-slate-700">Registered email address</label>
                <input id="email" name="email" type="email" maxlength="254" autocomplete="email" required value="{{ old('email') }}" class="w-full rounded-lg border border-slate-300 px-3 py-3">
                @error('email')
                    <p class="mt-1 text-sm text-red-700">{{ $message }}</p>
                @enderror
            </div>
            <button type="submit" class="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-blue-800">
                Send password setup link
            </button>
        </form>

        @if (session('status'))
            <p class="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">{{ session('status') }}</p>
        @endif
    </div>
</div>
@endsection

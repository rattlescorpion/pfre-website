@extends('layouts.app')

@section('title', 'PFRE Password Enrollment')

@section('content')
<div class="mx-auto max-w-xl px-4 py-10">
    <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 class="text-2xl font-semibold text-slate-900">Password enrollment</h1>
        <p class="mt-2 text-sm text-slate-600">Registered account: <strong>{{ $email }}</strong></p>

        @if ($alreadyEnrolled)
            <p class="mt-5 rounded-lg bg-blue-50 p-4 text-sm text-blue-900">
                A password is already configured for this account. This enrollment link cannot be used to replace it.
            </p>
        @else
            <p class="mt-5 text-sm text-slate-700">
                We will send a one-time setup link to the registered email address. The link expires after 30 minutes and can be used only once.
            </p>
            <form method="POST" action="{{ route('password-enrollment.send') }}" class="mt-6">
                @csrf
                <button type="submit" class="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-blue-800">
                    Send password setup link
                </button>
            </form>
        @endif

        @if (session('status'))
            <p class="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">{{ session('status') }}</p>
        @endif
        @error('enrollment')
            <p class="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{{ $message }}</p>
        @enderror
    </div>
</div>
@endsection

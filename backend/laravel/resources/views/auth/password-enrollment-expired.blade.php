@extends('layouts.app')

@section('title', 'Password Link Expired')

@section('content')
<div class="mx-auto max-w-xl px-4 py-10">
    <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 class="text-2xl font-semibold text-slate-900">This setup link is no longer valid</h1>
        <p class="mt-3 text-sm text-slate-700">The link may have expired, already been used, or the account may already have a password. Sign in and request a new link if enrollment is still required.</p>
        <a href="{{ route('login') }}" class="mt-6 inline-block rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white">Return to sign in</a>
    </div>
</div>
@endsection

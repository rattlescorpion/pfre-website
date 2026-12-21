@extends('layouts.app')

@section('title', 'Password Link Expired')

@section('content')
<div class="mx-auto flex min-h-[65vh] max-w-3xl items-center justify-center py-8 sm:py-12">
    <div class="w-full rounded-2xl border border-gray-200 bg-white p-7 text-center shadow-xl dark:border-gray-700 dark:bg-gray-800 sm:p-10">
        <div class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-2xl text-amber-700 dark:bg-amber-950 dark:text-amber-300" aria-hidden="true">!</div>
        <p class="mt-6 text-sm font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">Account security</p>
        <h1 class="mt-2 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">This setup link is no longer valid</h1>
        <p class="mx-auto mt-3 max-w-xl text-sm leading-6 text-gray-600 dark:text-gray-300">The link may have expired, already been used, or your account may already have a password. If you still need to complete enrollment, request a fresh link using your registered email address.</p>
        <div class="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <a href="{{ route('password-enrollment.create') }}" class="pfre-btn-primary">Request a new setup link</a>
            <a href="{{ route('login') }}" class="pfre-btn-secondary">Return to sign in</a>
        </div>
    </div>
</div>
@endsection

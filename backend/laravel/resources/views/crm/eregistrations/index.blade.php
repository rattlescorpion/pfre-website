@extends('layouts.app')
@section('title', 'e-Registration')
@section('page-title', 'CRM / e-Registration')
@section('content')
<div class="pfre-page">
    <x-page-header eyebrow="CRM" title="e-Registration" description="MahaRERA and property registration workspace." />
    <section class="pfre-card p-6 sm:p-8">
        <div class="mx-auto max-w-2xl text-center">
            <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300" aria-hidden="true">
                <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M8 7h8M8 11h8m-8 4h4m-7 5h14a2 2 0 002-2V6a2 2 0 00-2-2H7L3 8v10a2 2 0 002 2z"/>
                </svg>
            </div>
            <h2 class="mt-4 text-lg font-semibold text-gray-900 dark:text-white">Module not yet connected</h2>
            <p class="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">
                The e-Registration workflow is not available in this Laravel workspace yet. Registration records and KYC documents will remain hidden until tenant-scoped access, encrypted data handling and authorized document workflows are implemented.
            </p>
            <p class="mt-4 text-xs text-gray-500 dark:text-gray-400">
                No PAN, Aadhaar, contact or property records are displayed by this placeholder.
            </p>
        </div>
    </section>
</div>
@endsection
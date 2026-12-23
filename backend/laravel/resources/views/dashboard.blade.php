@extends('layouts.app')
@section('title', 'Dashboard')
@section('page-title', 'Dashboard')
@section('content')
<div class="pfre-page space-y-7">
    <x-page-header eyebrow="OMNI 360° WORKSPACE" :title="'Good ' . $greeting . ', ' . (auth()->check() ? auth()->user()->name : 'User') . '!'" description="A clear view of your Property Finder Real Estate operations.">
        <a href="{{ route('crm.leads.create') }}" class="pfre-btn-primary">＋ <span class="ml-2">Add New Lead</span></a>
    </x-page-header>
    <section aria-labelledby="workspace-summary-title" class="space-y-4">
        <div class="flex flex-wrap items-end justify-between gap-2">
            <div>
                <h2 id="workspace-summary-title" class="text-lg font-bold text-gray-900 dark:text-white">Workspace summary</h2>
                <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Current records across your workspace</p>
            </div>
            <span class="rounded-full border border-primary-100 bg-primary-50 px-3 py-1 text-xs font-semibold text-primary-700 dark:border-primary-900 dark:bg-primary-950 dark:text-primary-300">Live workspace data</span>
        </div>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            @php
                $summaryCards = [
                    ['label' => 'Active leads', 'value' => $kpis['active_leads'], 'detail' => 'Open lead records', 'mark' => 'L', 'icon' => 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300', 'top' => 'border-t-blue-500'],
                    ['label' => 'Active properties', 'value' => $kpis['active_properties'], 'detail' => 'Available property records', 'mark' => 'P', 'icon' => 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300', 'top' => 'border-t-indigo-500'],
                    ['label' => 'Projects', 'value' => $kpis['active_projects'], 'detail' => 'Projects in this workspace', 'mark' => '↗', 'icon' => 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300', 'top' => 'border-t-amber-500'],
                    ['label' => 'Contacts', 'value' => $kpis['contacts'], 'detail' => 'People and business contacts', 'mark' => 'C', 'icon' => 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300', 'top' => 'border-t-emerald-500'],
                ];
            @endphp
            @foreach ($summaryCards as $card)
                <article class="pfre-card group border-t-4 {{ $card['top'] }} p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
                    <div class="flex items-start justify-between gap-3">
                        <div class="min-w-0">
                            <p class="text-sm font-semibold text-gray-600 dark:text-gray-300">{{ $card['label'] }}</p>
                            <p class="mt-3 text-3xl font-extrabold tracking-tight tabular-nums text-gray-950 dark:text-white">{{ number_format($card['value']) }}</p>
                        </div>
                        <span aria-hidden="true" class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold {{ $card['icon'] }}">{{ $card['mark'] }}</span>
                    </div>
                    <p class="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">{{ $card['detail'] }}</p>
                </article>
            @endforeach
        </div>
    </section>
    <section class="grid grid-cols-1 gap-4 lg:grid-cols-3" aria-label="Workspace guidance">
        <div class="pfre-card p-5 lg:col-span-2">
            <p class="text-xs font-bold uppercase tracking-wider text-primary-600 dark:text-primary-400">Your operating workspace</p>
            <h2 class="mt-2 text-lg font-bold text-gray-900 dark:text-white">One connected view of your business</h2>
            <p class="mt-2 max-w-2xl text-sm leading-6 text-gray-600 dark:text-gray-300">Manage leads, property inventory, projects and contacts from the Omni 360° workspace. Use the summary above to monitor your current records and the lead action to capture a new opportunity.</p>
        </div>
        <div class="rounded-xl border border-primary-100 bg-primary-50 p-5 dark:border-primary-900 dark:bg-primary-950/40">
            <p class="text-sm font-bold text-primary-900 dark:text-primary-200">Quick action</p>
            <p class="mt-2 text-sm leading-5 text-primary-800 dark:text-primary-300">Capture a new enquiry and keep your pipeline up to date.</p>
            <a href="{{ route('crm.leads.create') }}" class="mt-4 inline-flex min-h-10 items-center rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2">Create a lead <span class="ml-2" aria-hidden="true">→</span></a>
        </div>
    </section>
</div>

@php
    $tenantContext = request()->attributes->get('website_tenant', []);
    $tenantRoles = is_array($tenantContext) && is_array($tenantContext['role_keys'] ?? null) ? $tenantContext['role_keys'] : [];
    $canExportOrganization = in_array('owner', $tenantRoles, true) || in_array('super_admin', $tenantRoles, true);
@endphp
@if ($canExportOrganization)
    <section class="pfre-card space-y-4 p-5" aria-labelledby="organization-export-title">
        <div>
            <p class="text-xs font-bold uppercase tracking-wider text-primary-600 dark:text-primary-400">Data portability</p>
            <h2 id="organization-export-title" class="mt-2 text-lg font-bold text-gray-900 dark:text-white">Organization data export</h2>
            <p class="mt-1 max-w-3xl text-sm leading-6 text-gray-600 dark:text-gray-300">Download a tenant-scoped ZIP containing separate UTF-8 CSV files and a manifest. Sensitive identity and authentication fields are excluded.</p>
        </div>
        <div class="flex flex-col gap-3 sm:flex-row">
            <a href="{{ url('/api/website/v1/export.zip?scope=active') }}" class="pfre-btn-primary inline-flex min-h-11 items-center justify-center">Export active records</a>
            <a href="{{ url('/api/website/v1/export.zip?scope=all') }}" class="inline-flex min-h-11 items-center justify-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700">Export all records</a>
        </div>
        <p class="text-xs text-gray-500 dark:text-gray-400">Exports are limited to 3 requests per minute. Keep downloaded archives in a secure location.</p>
    </section>
@endif

@endsection

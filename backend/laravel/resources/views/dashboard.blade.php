@extends('layouts.app')
@section('title', 'Dashboard')
@section('page-title', 'Dashboard')
@section('content')
<div class="pfre-page">
    <x-page-header eyebrow="Workspace overview" :title="'Good ' . $greeting . ', ' . (auth()->check() ? auth()->user()->name : 'User') . '!'" description="Your PFRE operations at a glance.">
        <a href="{{ route('crm.leads.create') }}" class="pfre-btn-primary">Add New Lead</a>
    </x-page-header>
    <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <article class="pfre-card border-t-4 border-primary-500 p-5">
            <h2 class="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Active Leads</h2>
            <p class="mt-3 text-3xl font-bold tabular-nums text-gray-900 dark:text-white">{{ $kpis['active_leads'] }}</p>
            <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Across all Mumbai locations</p>
        </article>
        <article class="pfre-card border-t-4 border-red-500 p-5">
            <h2 class="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Pending Rent</h2>
            <p class="mt-3 text-3xl font-bold tabular-nums text-gray-900 dark:text-white">₹{{ number_format($kpis['pending_rent']) }}</p>
            <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Requires follow-up</p>
        </article>
        <article class="pfre-card border-t-4 border-amber-500 p-5">
            <h2 class="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Open Tickets</h2>
            <p class="mt-3 text-3xl font-bold tabular-nums text-gray-900 dark:text-white">{{ $kpis['open_tickets'] }}</p>
            <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Facility and support requests</p>
        </article>
        <article class="pfre-card border-t-4 border-emerald-500 p-5">
            <h2 class="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Revenue This Month</h2>
            <p class="mt-3 text-3xl font-bold tabular-nums text-gray-900 dark:text-white">₹{{ number_format($kpis['monthly_revenue']) }}</p>
            <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Current financial period</p>
        </article>
    </div>
</div>
@endsection
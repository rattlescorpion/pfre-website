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
            <p class="mt-3 text-3xl font-bold tabular-nums text-gray-900 dark:text-white">{{ number_format($kpis['active_leads']) }}</p>
            <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Open leads in this workspace</p>
        </article>
        <article class="pfre-card border-t-4 border-blue-500 p-5">
            <h2 class="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Active Properties</h2>
            <p class="mt-3 text-3xl font-bold tabular-nums text-gray-900 dark:text-white">{{ number_format($kpis['active_properties']) }}</p>
            <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Available property records</p>
        </article>
        <article class="pfre-card border-t-4 border-amber-500 p-5">
            <h2 class="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Projects</h2>
            <p class="mt-3 text-3xl font-bold tabular-nums text-gray-900 dark:text-white">{{ number_format($kpis['active_projects']) }}</p>
            <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Projects in this workspace</p>
        </article>
        <article class="pfre-card border-t-4 border-emerald-500 p-5">
            <h2 class="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Contacts</h2>
            <p class="mt-3 text-3xl font-bold tabular-nums text-gray-900 dark:text-white">{{ number_format($kpis['contacts']) }}</p>
            <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Contacts in this workspace</p>
        </article>
    </div>
</div>
@endsection

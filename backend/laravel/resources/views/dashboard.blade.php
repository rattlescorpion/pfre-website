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
                    ['label' => 'Active leads', 'value' => $kpis['active_leads'], 'detail' => 'Open lead records', 'tone' => 'blue', 'mark' => 'L'],
                    ['label' => 'Active properties', 'value' => $kpis['active_properties'], 'detail' => 'Available property records', 'tone' => 'indigo', 'mark' => 'P'],
                    ['label' => 'Projects', 'value' => $kpis['active_projects'], 'detail' => 'Projects in this workspace', 'tone' => 'amber', 'mark' => '↗'],
                    ['label' => 'Contacts', 'value' => $kpis['contacts'], 'detail' => 'People and business contacts', 'tone' => 'emerald', 'mark' => 'C'],
                ];
            @endphp
            @foreach ($summaryCards as $card)
                <article class="pfre-card group p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
                    <div class="flex items-start justify-between gap-3">
                        <div class="min-w-0">
                            <p class="text-sm font-semibold text-gray-600 dark:text-gray-300">{{ $card['label'] }}</p>
                            <p class="mt-3 text-3xl font-extrabold tracking-tight tabular-nums text-gray-950 dark:text-white">{{ number_format($card['value']) }}</p>
                        </div>
                        <span aria-hidden="true" class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-{{ $card['tone'] }}-50 text-lg font-bold text-{{ $card['tone'] }}-700 dark:bg-{{ $card['tone'] }}-950 dark:text-{{ $card['tone'] }}-300">{{ $card['mark'] }}</span>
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
@endsection

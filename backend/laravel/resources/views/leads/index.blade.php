@extends('layouts.app')
@section('title', 'Leads')
@section('page-title', 'Leads')
@section('content')
<div class="pfre-page space-y-6">
    <x-page-header eyebrow="OMNI 360° · CRM" title="Leads" description="Search and manage your organisation's enquiries and follow-ups.">
        <a href="{{ route('crm.leads.create') }}" class="pfre-btn-primary">＋ <span class="ml-2">Add Lead</span></a>
    </x-page-header>
    @if (session('success')) <x-alert type="success">{{ session('success') }}</x-alert> @endif
    <section class="pfre-card p-4 sm:p-5">
        <form method="GET" action="{{ route('crm.leads.index') }}" class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_220px_auto]">
            <label class="sr-only" for="lead-search">Search leads</label>
            <input id="lead-search" name="search" value="{{ $search }}" type="search" placeholder="Search name, phone, email or locality" class="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-white">
            <label class="sr-only" for="lead-stage">Filter by stage</label>
            <select id="lead-stage" name="stage" class="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-white">
                <option value="">All stages</option>
                @foreach (['new'=>'New','contacted'=>'Contacted','visit_scheduled'=>'Visit scheduled','negotiation'=>'Negotiation','closed'=>'Closed','lost'=>'Lost'] as $value=>$label)
                    <option value="{{ $value }}" @selected($stage === $value)>{{ $label }}</option>
                @endforeach
            </select>
            <div class="flex gap-2"><button class="pfre-btn-primary" type="submit">Apply</button><a class="pfre-btn-secondary" href="{{ route('crm.leads.index') }}">Clear</a></div>
        </form>
    </section>
    <section class="pfre-card overflow-hidden">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-5 py-4 dark:border-gray-700">
            <h2 class="font-bold text-gray-900 dark:text-white">Lead pipeline</h2>
            <span class="text-xs text-gray-500 dark:text-gray-400">{{ $leads->count() }} shown · up to 200 recent active records</span>
        </div>
        @if ($leads->isEmpty())
            <div class="px-6 py-14 text-center">
                <p class="font-semibold text-gray-900 dark:text-white">No matching leads</p>
                <p class="mt-1 text-sm text-gray-500">Try a different search or create your first enquiry.</p>
                <a href="{{ route('crm.leads.create') }}" class="pfre-btn-primary mt-4 inline-flex">Add Lead</a>
            </div>
        @else
            <div class="overflow-x-auto">
                <table class="min-w-full divide-y divide-gray-100 text-sm dark:divide-gray-700">
                    <thead class="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                        <tr><th class="px-5 py-3">Lead</th><th class="px-5 py-3">Requirement</th><th class="px-5 py-3">Stage</th><th class="px-5 py-3">Follow-up</th><th class="px-5 py-3 text-right">Action</th></tr>
                    </thead>
                    <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
                    @foreach ($leads as $lead)
                        <tr class="hover:bg-gray-50/70 dark:hover:bg-gray-800/60">
                            <td class="px-5 py-4"><a href="{{ route('crm.leads.show', $lead->id) }}" class="font-semibold text-primary-700 hover:underline dark:text-primary-300">{{ $lead->name }}</a><p class="mt-1 text-xs text-gray-500">{{ $lead->phone }}{{ $lead->email ? ' · '.$lead->email : '' }}</p></td>
                            <td class="px-5 py-4"><span class="capitalize text-gray-800 dark:text-gray-200">{{ str_replace('_',' ', $lead->intent) }}</span><p class="mt-1 text-xs text-gray-500">{{ $lead->locality ?: 'Location not specified' }}{{ $lead->budget ? ' · ₹'.$lead->budget : '' }}</p></td>
                            <td class="px-5 py-4"><span class="inline-flex rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold capitalize text-blue-700 dark:bg-blue-950 dark:text-blue-300">{{ str_replace('_',' ', $lead->stage) }}</span></td>
                            <td class="px-5 py-4 text-gray-600 dark:text-gray-300">{{ $lead->follow_up_at ? \Illuminate\Support\Carbon::parse($lead->follow_up_at)->format('d M Y') : '—' }}</td>
                            <td class="px-5 py-4 text-right"><a href="{{ route('crm.leads.show', $lead->id) }}" class="font-semibold text-primary-700 hover:underline dark:text-primary-300">Open →</a></td>
                        </tr>
                    @endforeach
                    </tbody>
                </table>
            </div>
        @endif
    </section>
</div>
@endsection

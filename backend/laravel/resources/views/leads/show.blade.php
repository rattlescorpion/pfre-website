@extends('layouts.app')
@section('title', $lead['name'].' · Lead')
@section('page-title', 'Lead details')
@section('content')
<div class="pfre-page mx-auto max-w-5xl space-y-6">
    <nav class="text-sm text-gray-500"><a href="{{ route('crm.leads.index') }}" class="hover:text-primary-600">Leads</a> / {{ $lead['name'] }}</nav>
    @if (session('success')) <x-alert type="success">{{ session('success') }}</x-alert> @endif
    <section class="pfre-card p-5 sm:p-7">
        <div class="flex flex-wrap items-start justify-between gap-4">
            <div><p class="text-xs font-bold uppercase tracking-wider text-primary-600">Lead record</p><h1 class="mt-2 text-2xl font-extrabold text-gray-900 dark:text-white">{{ $lead['name'] }}</h1><p class="mt-1 text-sm text-gray-500">{{ $lead['phone'] }}{{ !empty($lead['email']) ? ' · '.$lead['email'] : '' }}</p></div>
            <div class="flex flex-wrap gap-2"><a href="{{ route('crm.leads.edit', $lead['id']) }}" class="pfre-btn-primary">Edit lead</a><a href="{{ route('crm.leads.index') }}" class="pfre-btn-secondary">Back to leads</a></div>
        </div>
        <dl class="mt-7 grid grid-cols-1 gap-5 border-t border-gray-100 pt-6 sm:grid-cols-2 lg:grid-cols-3 dark:border-gray-700">
            @foreach (['Requirement'=>str_replace('_',' ', $lead['intent'] ?? '—'),'Stage'=>str_replace('_',' ', $lead['stage'] ?? '—'),'Source'=>$lead['source'] ?? '—','Location'=>$lead['locality'] ?? '—','Budget'=>$lead['budget'] ? '₹'.$lead['budget'] : '—','Follow-up'=>$lead['follow_up_at'] ?? 'Not scheduled'] as $label=>$value)
                <div><dt class="text-xs font-semibold uppercase tracking-wide text-gray-500">{{ $label }}</dt><dd class="mt-1 text-sm font-medium capitalize text-gray-900 dark:text-white">{{ $value }}</dd></div>
            @endforeach
        </dl>
        @if (!empty($lead['notes'])) <div class="mt-6 border-t border-gray-100 pt-5 dark:border-gray-700"><h2 class="text-sm font-bold text-gray-800 dark:text-white">Notes</h2><p class="mt-2 whitespace-pre-wrap text-sm text-gray-600 dark:text-gray-300">{{ $lead['notes'] }}</p></div> @endif
        @if (!empty($lead['shareable_listing_text'])) <div class="mt-5 rounded-lg bg-gray-50 p-4 dark:bg-gray-800"><p class="text-xs font-semibold uppercase text-gray-500">Shareable listing text</p><p class="mt-1 text-sm text-gray-800 dark:text-gray-200">{{ $lead['shareable_listing_text'] }}</p></div> @endif
    </section>
    <section class="pfre-card p-5 sm:p-6">
        <h2 class="font-bold text-gray-900 dark:text-white">Activity history</h2>
        <ol class="mt-4 space-y-4">
            @forelse ($activity as $event)
                <li class="flex gap-3"><span class="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-primary-500"></span><div><p class="text-sm font-medium text-gray-800 dark:text-gray-200">{{ $event->description }}</p><p class="mt-1 text-xs text-gray-500">{{ str_replace('_',' ', $event->event_type) }} · {{ \Illuminate\Support\Carbon::parse($event->created_at)->timezone('Asia/Kolkata')->format('d M Y, h:i A') }}</p></div></li>
            @empty <li class="text-sm text-gray-500">No activity recorded yet.</li> @endforelse
        </ol>
    </section>
    <section class="flex justify-end"><form method="POST" action="{{ route('crm.leads.archive', $lead['id']) }}" onsubmit="return confirm('Archive this lead? It will be hidden from the active list but retained in the audit trail.')">@csrf @method('DELETE')<button class="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300" type="submit">Archive lead</button></form></section>
</div>
@endsection

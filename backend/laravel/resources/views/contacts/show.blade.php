@extends('layouts.app')
@section('title', ($contact['display_name'] ?? 'Contact').' · Contacts 360°')
@section('page-title', 'Contact details')
@section('content')
<div class="pfre-page mx-auto max-w-5xl space-y-6">
    <nav class="text-sm text-gray-500"><a href="{{ route('contacts.index') }}" class="hover:text-primary-600">Contacts 360°</a> / {{ $contact['display_name'] }}</nav>
    @if (session('success')) <x-alert type="success" :message="session('success')" /> @endif
    <section class="pfre-card p-5 sm:p-7">
        <div class="flex flex-wrap items-start justify-between gap-4">
            <div><p class="text-xs font-bold uppercase tracking-wider text-primary-600">Contact record</p><h1 class="mt-2 text-2xl font-extrabold text-gray-900 dark:text-white">{{ $contact['display_name'] }}</h1><p class="mt-1 text-sm text-gray-500">{{ $contact['contact_type'] ?: 'Other' }} · {{ $contact['life_status'] ?: 'unknown' }}</p></div>
            <div class="flex flex-wrap gap-2"><a href="{{ route('contacts.edit',$contact['id']) }}" class="pfre-btn-primary">Edit contact</a><a href="{{ route('contacts.index') }}" class="pfre-btn-secondary">Back to contacts</a></div>
        </div>
        <dl class="mt-7 grid grid-cols-1 gap-5 border-t border-gray-100 pt-6 sm:grid-cols-2 lg:grid-cols-3 dark:border-gray-700">
            @foreach (['First Name'=>$contact['first_name'] ?? '—','Middle Name'=>$contact['middle_name'] ?? '—','Last Name'=>$contact['last_name'] ?? '—','Primary Phone'=>$contact['primary_phone'] ?: '—','WhatsApp'=>$contact['wa_phone'] ?: '—','Email'=>$contact['email'] ?: '—','Company'=>$contact['company'] ?: '—','City'=>$contact['city'] ?: '—','Budget'=>$contact['budget_range'] ?: '—','Birthday'=>$contact['birthday'] ?: '—','Anniversary'=>$contact['anniversary'] ?: '—'] as $label=>$value)
                <div><dt class="text-xs font-semibold uppercase tracking-wide text-gray-500">{{ $label }}</dt><dd class="mt-1 text-sm font-medium text-gray-900 dark:text-white">{{ $value }}</dd></div>
            @endforeach
        </dl>
        @if (!empty($contact['address'])) <div class="mt-6 border-t border-gray-100 pt-5 dark:border-gray-700"><h2 class="text-sm font-bold text-gray-800 dark:text-white">Address</h2><p class="mt-2 whitespace-pre-wrap text-sm text-gray-600 dark:text-gray-300">{{ $contact['address'] }}</p></div> @endif
        @if (!empty($contact['notes'])) <div class="mt-5 border-t border-gray-100 pt-5 dark:border-gray-700"><h2 class="text-sm font-bold text-gray-800 dark:text-white">Internal notes</h2><p class="mt-2 whitespace-pre-wrap text-sm text-gray-600 dark:text-gray-300">{{ $contact['notes'] }}</p></div> @endif
    </section>
    <section class="pfre-card p-5 sm:p-6">
        <h2 class="font-bold text-gray-900 dark:text-white">Activity timeline</h2>
        <ol class="mt-4 space-y-4">
            @forelse ($timeline as $event)
                <li class="flex gap-3"><span class="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-primary-500"></span><div><p class="text-sm font-medium text-gray-800 dark:text-gray-200">{{ $event->title }}</p><p class="mt-1 text-xs text-gray-500">{{ str_replace('_',' ',$event->event_type) }} · {{ \Illuminate\Support\Carbon::parse($event->occurred_at)->timezone('Asia/Kolkata')->format('d M Y, h:i A') }}</p></div></li>
            @empty <li class="text-sm text-gray-500">No activity recorded yet.</li> @endforelse
        </ol>
    </section>
    <section class="flex justify-end"><form method="POST" action="{{ route('contacts.archive',$contact['id']) }}" onsubmit="return confirm('Archive this contact? The record and activity history will be retained.')">@csrf @method('DELETE')<button class="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300" type="submit">Archive contact</button></form></section>
</div>
@endsection

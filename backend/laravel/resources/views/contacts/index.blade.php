@extends('layouts.app')
@section('title', 'Contacts 360°')
@section('page-title', 'Contacts 360°')
@section('content')
<div class="pfre-page space-y-6">
    <x-page-header eyebrow="OMNI 360° · PEOPLE" title="Contacts 360°" description="One tenant-scoped contact register with a shared name dictionary and activity history.">
        <a href="{{ route('contacts.create') }}" class="pfre-btn-primary">＋ <span class="ml-2">Add Contact</span></a>
    </x-page-header>
    @if (session('success')) <x-alert type="success" :message="session('success')" /> @endif
    <section class="pfre-card p-4 sm:p-5">
        <form method="GET" action="{{ route('contacts.index') }}" class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_190px_190px_auto]">
            <label class="sr-only" for="contact-search">Search contacts</label>
            <input id="contact-search" name="search" value="{{ $search }}" type="search" placeholder="Search name, phone, email, company or city" class="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-white">
            <label class="sr-only" for="contact-type">Contact type</label>
            <select id="contact-type" name="type" class="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-white">
                <option value="">All contact types</option>
                @foreach (['Buyer','Seller','Tenant','Owner','Landlord','Builder','Channel Partner','Vendor','Other'] as $value)
                    <option value="{{ $value }}" @selected($type === $value)>{{ $value }}</option>
                @endforeach
            </select>
            <label class="sr-only" for="contact-life-status">Life status</label>
            <select id="contact-life-status" name="life_status" class="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-white">
                <option value="">All life statuses</option>
                <option value="alive" @selected($lifeStatus === 'alive')>Alive</option>
                <option value="deceased" @selected($lifeStatus === 'deceased')>Deceased</option>
                <option value="unknown" @selected($lifeStatus === 'unknown')>Unknown</option>
            </select>
            <div class="flex gap-2"><button class="pfre-btn-primary" type="submit">Apply</button><a class="pfre-btn-secondary" href="{{ route('contacts.index') }}">Clear</a></div>
        </form>
    </section>
    <section class="pfre-card overflow-hidden">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-5 py-4 dark:border-gray-700">
            <h2 class="font-bold text-gray-900 dark:text-white">Contact register</h2>
            <span class="text-xs text-gray-500">{{ $contacts->count() }} shown · {{ $totalCount }} active records</span>
        </div>
        @if ($contacts->isEmpty())
            <div class="px-6 py-14 text-center">
                <p class="font-semibold text-gray-900 dark:text-white">No matching contacts</p>
                <p class="mt-1 text-sm text-gray-500">Try another search or add a contact.</p>
                <a href="{{ route('contacts.create') }}" class="pfre-btn-primary mt-4 inline-flex">Add Contact</a>
            </div>
        @else
            <div class="overflow-x-auto">
                <table class="min-w-full divide-y divide-gray-100 text-sm dark:divide-gray-700">
                    <thead class="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                        <tr><th class="px-5 py-3">Contact</th><th class="px-5 py-3">Type</th><th class="px-5 py-3">Company / City</th><th class="px-5 py-3">Lifecycle</th><th class="px-5 py-3 text-right">Action</th></tr>
                    </thead>
                    <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
                    @foreach ($contacts as $contact)
                        <tr class="hover:bg-gray-50/70 dark:hover:bg-gray-800/60">
                            <td class="px-5 py-4"><a href="{{ route('contacts.show', $contact->id) }}" class="font-semibold text-primary-700 hover:underline dark:text-primary-300">{{ $contact->display_name ?: trim(($contact->first_name ?? '').' '.($contact->middle_name ?? '').' '.($contact->last_name ?? '')) }}</a><p class="mt-1 text-xs text-gray-500">{{ $contact->primary_phone ?: 'No phone' }}{{ $contact->email ? ' · '.$contact->email : '' }}</p></td>
                            <td class="px-5 py-4 text-gray-700 dark:text-gray-300">{{ $contact->contact_type ?: 'Other' }}</td>
                            <td class="px-5 py-4 text-gray-600 dark:text-gray-300">{{ $contact->company ?: '—' }}<p class="mt-1 text-xs text-gray-500">{{ $contact->city ?: '—' }}</p></td>
                            <td class="px-5 py-4"><span class="inline-flex rounded-full px-2.5 py-1 text-xs font-semibold {{ $contact->life_status === 'deceased' ? 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200' : 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300' }}">{{ ucfirst($contact->life_status ?: 'unknown') }}</span></td>
                            <td class="px-5 py-4 text-right"><a href="{{ route('contacts.show', $contact->id) }}" class="font-semibold text-primary-700 hover:underline dark:text-primary-300">Open →</a></td>
                        </tr>
                    @endforeach
                    </tbody>
                </table>
            </div>
        @endif
    </section>
</div>
@endsection

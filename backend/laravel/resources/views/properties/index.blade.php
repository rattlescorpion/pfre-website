@extends('layouts.app')

@section('title', 'Property Inventory')
@section('page-title', 'Inventory / Properties')

@section('content')
<div class="mx-auto max-w-7xl space-y-6">
    <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
            <p class="text-sm font-medium text-primary-600">Inventory</p>
            <h1 class="mt-1 text-2xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-3xl">Property Inventory</h1>
            <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">View and manage property listings in your workspace.</p>
        </div>
        <a href="{{ route('inventory.properties.create') }}" class="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500">+ Add Property</a>
    </div>
    <section class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div class="border-b border-gray-200 px-5 py-4 dark:border-gray-700">
            <h2 class="text-base font-semibold text-gray-900 dark:text-white">All properties</h2>
            <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ $properties->count() }} records in this view</p>
        </div>
        <div class="overflow-x-auto">
            <table class="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead class="bg-gray-50 dark:bg-gray-700/60"><tr>
                    <th class="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-300">Property</th>
                    <th class="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-300">Type</th>
                    <th class="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-300">Price</th>
                    <th class="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-300">Status</th>
                </tr></thead>
                <tbody class="divide-y divide-gray-200 bg-white dark:divide-gray-700 dark:bg-gray-800">
                @forelse($properties as $property)
                    <tr class="transition hover:bg-gray-50 dark:hover:bg-gray-700/40">
                        <td class="px-5 py-4"><div class="font-semibold text-gray-900 dark:text-white">{{ $property->name }}</div><div class="mt-1 text-xs text-gray-500 dark:text-gray-400">{{ $property->locality }}</div></td>
                        <td class="whitespace-nowrap px-5 py-4 text-sm capitalize text-gray-600 dark:text-gray-300">{{ str_replace('_', ' ', $property->type) }}</td>
                        <td class="whitespace-nowrap px-5 py-4 text-sm font-medium tabular-nums text-gray-900 dark:text-white">{{ $property->price !== null ? '₹'.number_format((float) $property->price) : 'Not specified' }}</td>
                        <td class="whitespace-nowrap px-5 py-4"><span class="inline-flex rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700 dark:bg-green-900/30 dark:text-green-300">{{ ucfirst(str_replace('_', ' ', $property->status ?? 'available')) }}</span></td>
                    </tr>
                @empty
                    <tr><td colspan="4" class="px-5 py-14 text-center"><p class="text-sm font-semibold text-gray-900 dark:text-white">No properties added yet</p><p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Create your first property listing to start building your inventory.</p><a href="{{ route('inventory.properties.create') }}" class="mt-4 inline-flex text-sm font-semibold text-primary-600 hover:text-primary-700">Add your first property</a></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </section>
</div>
@endsection
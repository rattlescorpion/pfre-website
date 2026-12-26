@extends('layouts.app')
@section('title', 'Property Inventory')
@section('page-title', 'Inventory / Properties')
@section('content')
<div class="pfre-page">
    <x-page-header eyebrow="Inventory" title="Property Inventory" description="View and manage property listings in your workspace.">
        <a href="{{ route('inventory.properties.create') }}" class="pfre-btn-primary">Add Property</a>
    </x-page-header>
    <section class="pfre-card p-4">
        <form method="GET" action="{{ route('inventory.properties.index') }}" class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1fr)_180px_180px_190px_auto]">
            <input name="search" value="{{ $filters['search'] }}" type="search" maxlength="120" placeholder="Search property, project, address or locality" class="pfre-form-control">
            <select name="intent" class="pfre-form-control">
                <option value="">All intents</option>
                @foreach(['buy'=>'Sale','rent'=>'Rent','commercial'=>'Commercial','lease'=>'Lease'] as $key=>$label)
                    <option value="{{ $key }}" @selected($filters['intent'] === $key)>{{ $label }}</option>
                @endforeach
            </select>
            <select name="type" class="pfre-form-control">
                <option value="">All property types</option>
                @foreach(['flat_apartment'=>'Flat / Apartment','shop'=>'Shop','office'=>'Office','plot'=>'Plot','villa'=>'Villa'] as $key=>$label)
                    <option value="{{ $key }}" @selected($filters['type'] === $key)>{{ $label }}</option>
                @endforeach
            </select>
            <select name="publication_status" class="pfre-form-control">
                <option value="">All publication states</option>
                @foreach(['draft'=>'Draft','published'=>'Published','unpublished'=>'Unpublished'] as $key=>$label)
                    <option value="{{ $key }}" @selected($filters['publication_status'] === $key)>{{ $label }}</option>
                @endforeach
            </select>
            <div class="flex gap-2"><button class="pfre-btn-primary" type="submit">Apply</button><a class="pfre-btn-secondary" href="{{ route('inventory.properties.index') }}">Clear</a></div>
        </form>
    </section>
    <section class="pfre-card overflow-hidden">
        <div class="pfre-card-header">
            <h2 class="text-base font-semibold text-gray-900 dark:text-white">All properties</h2>
            <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ $properties->total() }} records found · page {{ $properties->currentPage() }} of {{ $properties->lastPage() }}</p>
        </div>
        <div class="overflow-x-auto">
            <table class="pfre-table">
                <thead class="pfre-table-heading"><tr>
                    <th scope="col" class="pfre-table-cell">Property</th><th scope="col" class="pfre-table-cell">Type</th><th scope="col" class="pfre-table-cell">Price</th><th scope="col" class="pfre-table-cell">Status</th><th scope="col" class="pfre-table-cell">Action</th>
                </tr></thead>
                <tbody class="pfre-table-row">
                @forelse($properties as $property)
                    <tr class="transition hover:bg-gray-50 dark:hover:bg-gray-700/40">
                        <td class="px-5 py-4"><a href="{{ route('inventory.properties.show',$property->id) }}" class="font-semibold text-primary-700 hover:underline dark:text-primary-300">{{ $property->name }}</a><div class="mt-1 text-xs text-gray-500 dark:text-gray-400">{{ $property->project_name ?? 'No project' }} · {{ $property->locality }}</div><div class="mt-1 text-xs text-gray-500 dark:text-gray-400">{{ $property->display_district ?? 'District not recorded' }}{{ $property->display_taluka ? ' · '.$property->display_taluka : '' }}{{ $property->display_village ? ' · '.$property->display_village : '' }}</div></td>
                        <td class="whitespace-nowrap px-5 py-4 text-sm capitalize text-gray-600 dark:text-gray-300">{{ str_replace('_', ' ', $property->type) }}</td>
                        <td class="whitespace-nowrap px-5 py-4 text-sm font-medium tabular-nums text-gray-900 dark:text-white">{{ $property->price ?: 'Price on request' }}</td>
                        <td class="whitespace-nowrap px-5 py-4"><span class="inline-flex rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700 dark:bg-green-900/30 dark:text-green-300">{{ ucfirst(str_replace('_', ' ', $property->intent ?? 'buy')) }}</span></td><td class="px-5 py-4"><a class="font-semibold text-primary-700 hover:underline dark:text-primary-300" href="{{ route('inventory.properties.show',$property->id) }}">Open →</a></td>
                    </tr>
                @empty
                    <tr><td colspan="5" class="pfre-empty-state"><p class="font-semibold text-gray-900 dark:text-white">No properties added yet</p><p class="mt-1">Create your first property listing to start building your inventory.</p><a href="{{ route('inventory.properties.create') }}" class="mt-4 inline-flex font-semibold text-primary-600 hover:text-primary-700">Add your first property</a></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
        <div class="border-t border-gray-100 px-5 py-4 dark:border-gray-700">{{ $properties->links() }}</div>
    </section>
</div>
@endsection
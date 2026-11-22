@extends('layouts.app')

@section('title', 'Add Property')
@section('page-title', 'Inventory / Add Property')

@section('content')
<div class="mx-auto max-w-4xl space-y-6">
    <div><p class="text-sm font-medium text-primary-600">Inventory</p><h1 class="mt-1 text-2xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-3xl">Add New Property</h1><p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Enter the verified details for this property listing.</p></div>
    <form action="{{ route('inventory.properties.store') }}" method="POST" class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        @csrf
        <div class="space-y-6 p-5 sm:p-7">
            @if ($errors->any())
            <div role="alert" class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-900/20 dark:text-red-300"><p class="font-semibold">Please correct the following fields:</p><ul class="mt-2 list-inside list-disc">@foreach ($errors->all() as $error)<li>{{ $error }}</li>@endforeach</ul></div>
            @endif
            <section class="space-y-4">
                <h2 class="border-b border-gray-200 pb-3 text-base font-semibold text-gray-900 dark:border-gray-700 dark:text-white">Basic information</h2>
                <div><label for="name" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Property title <span class="text-red-600">*</span></label><input id="name" name="name" value="{{ old('name') }}" required maxlength="255" placeholder="e.g. 2BHK Apartment, Malad West" class="block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-white">@error('name')<p class="mt-1 text-sm text-red-600">{{ $message }}</p>@enderror</div>
                <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div><label for="type" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Property type <span class="text-red-600">*</span></label><select id="type" name="type" required class="block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-white"><option value="apartment" @selected(old('type', 'apartment') === 'apartment')>Apartment / Flat</option><option value="shop" @selected(old('type') === 'shop')>Commercial Shop</option><option value="office" @selected(old('type') === 'office')>Office Space</option><option value="plot" @selected(old('type') === 'plot')>Land / Plot</option><option value="villa" @selected(old('type') === 'villa')>Villa / Bungalow</option></select></div>
                    <div><label for="price" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Expected price (₹)</label><input id="price" name="price" type="number" min="0" step="0.01" value="{{ old('price') }}" placeholder="Enter amount" class="block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-white"></div>
                </div>
            </section>
            <section class="space-y-4">
                <h2 class="border-b border-gray-200 pb-3 text-base font-semibold text-gray-900 dark:border-gray-700 dark:text-white">Location</h2>
                <div><label for="address" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Full property address <span class="text-red-600">*</span></label><textarea id="address" name="address" rows="3" required maxlength="500" placeholder="Building, flat/unit, road and full address" class="block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-white">{{ old('address') }}</textarea></div>
                <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div><label for="locality" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Locality / Area</label><input id="locality" name="locality" value="{{ old('locality') }}" maxlength="500" placeholder="e.g. Malad West" class="block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-white"></div>
                    <div><label for="city" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">City</label><input id="city" name="city" value="{{ old('city', 'Mumbai') }}" maxlength="100" class="block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-white"></div>
                    <div><label for="state" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">State</label><input id="state" name="state" value="{{ old('state', 'Maharashtra') }}" maxlength="100" class="block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-white"></div>
                    <div><label for="pincode" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">PIN code</label><input id="pincode" name="pincode" value="{{ old('pincode') }}" maxlength="10" inputmode="numeric" placeholder="6-digit PIN code" class="block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-white"></div>
                </div>
            </section>
        </div>
        <div class="flex flex-col-reverse gap-3 border-t border-gray-200 bg-gray-50 px-5 py-4 dark:border-gray-700 dark:bg-gray-800/70 sm:flex-row sm:justify-end sm:px-7"><a href="{{ route('inventory.properties.index') }}" class="inline-flex min-h-11 items-center justify-center rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-white dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700">Cancel</a><button type="submit" class="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500">Save Property</button></div>
    </form>
</div>
@endsection
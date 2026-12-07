@extends('layouts.app')
@section('title', 'Add Property')
@section('page-title', 'Inventory / Add Property')
@section('content')
<div class="mx-auto w-full max-w-4xl space-y-6">
    <x-page-header eyebrow="Inventory" title="Add New Property" description="Enter the verified details for this property listing." />
    <form action="{{ route('inventory.properties.store') }}" method="POST" class="pfre-card">
        @csrf
        <div class="space-y-6 p-5 sm:p-7">
            @if ($errors->any())
                <div role="alert" class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-900/20 dark:text-red-300">
                    <p class="font-semibold">Please correct the following fields:</p>
                    <ul class="mt-2 list-inside list-disc">@foreach ($errors->all() as $error)<li>{{ $error }}</li>@endforeach</ul>
                </div>
            @endif
            <section class="space-y-4">
                <h2 class="pfre-section-title">Basic information</h2>
                <div><label for="name" class="pfre-form-label">Property title <span class="text-red-600">*</span></label><input id="name" name="name" value="{{ old('name') }}" required maxlength="255" placeholder="e.g. 2BHK Apartment, Malad West" class="pfre-form-control">@error('name')<p class="mt-1 text-sm text-red-600">{{ $message }}</p>@enderror</div>
                <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div><label for="intent" class="pfre-form-label">Requirement <span class="text-red-600">*</span></label><select id="intent" name="intent" required class="pfre-form-control"><option value="buy" @selected(old('intent', 'buy') === 'buy')>Sale / Buy</option><option value="rent" @selected(old('intent') === 'rent')>Rent</option><option value="commercial" @selected(old('intent') === 'commercial')>Commercial</option><option value="lease" @selected(old('intent') === 'lease')>Lease</option></select></div>
                    <div><label for="type" class="pfre-form-label">Property type <span class="text-red-600">*</span></label><select id="type" name="type" required class="pfre-form-control"><option value="flat_apartment" @selected(old('type', 'flat_apartment') === 'flat_apartment')>Apartment / Flat</option><option value="shop" @selected(old('type') === 'shop')>Commercial Shop</option><option value="office" @selected(old('type') === 'office')>Office Space</option><option value="plot" @selected(old('type') === 'plot')>Land / Plot</option><option value="villa" @selected(old('type') === 'villa')>Villa / Bungalow</option></select></div>
                    <div><label for="price" class="pfre-form-label">Expected price (₹)</label><input id="price" name="price" type="number" min="0" step="0.01" value="{{ old('price') }}" placeholder="Enter amount" class="pfre-form-control"></div>
                </div>
            </section>
            <section class="space-y-4">
                <h2 class="pfre-section-title">Location</h2>
                <div><label for="address" class="pfre-form-label">Full property address <span class="text-red-600">*</span></label><textarea id="address" name="address" rows="3" required maxlength="500" placeholder="Building, flat/unit, road and full address" class="pfre-form-control">{{ old('address') }}</textarea></div>
                <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div><label for="locality" class="pfre-form-label">Locality / Area</label><input id="locality" name="locality" value="{{ old('locality') }}" required maxlength="160" placeholder="e.g. Malad West" class="pfre-form-control"></div>
                    <div><label for="district" class="pfre-form-label">Maharashtra district <span class="text-red-600">*</span></label><select id="district" name="district" required class="pfre-form-control"><option value="">Select district</option>@foreach (['Ahilyanagar','Akola','Amravati','Beed','Bhandara','Buldhana','Chandrapur','Chhatrapati Sambhajinagar','Dharashiv','Dhule','Gadchiroli','Gondia','Hingoli','Jalgaon','Jalna','Kolhapur','Latur','Mumbai City','Mumbai Suburban','Nagpur','Nanded','Nandurbar','Nashik','Palghar','Parbhani','Pune','Raigad','Ratnagiri','Sangli','Satara','Sindhudurg','Solapur','Thane','Wardha','Washim','Yavatmal'] as $district)<option value="{{ $district }}" @selected(old('district') === $district)>{{ $district }}</option>@endforeach</select></div>
                    <div><label for="taluka" class="pfre-form-label">Taluka / Tehsil</label><input id="taluka" name="taluka" value="{{ old('taluka') }}" maxlength="160" class="pfre-form-control"></div>
                    <div><label for="village" class="pfre-form-label">Village</label><input id="village" name="village" value="{{ old('village') }}" maxlength="160" class="pfre-form-control"></div>
                    <div><label for="city" class="pfre-form-label">City</label><input id="city" name="city" value="{{ old('city', 'Mumbai') }}" maxlength="100" class="pfre-form-control"></div>
                    <div><label for="state" class="pfre-form-label">State</label><input id="state" name="state" value="{{ old('state', 'Maharashtra') }}" maxlength="100" class="pfre-form-control"></div>
                    <div><label for="pincode" class="pfre-form-label">PIN code</label><input id="pincode" name="pincode" value="{{ old('pincode') }}" maxlength="10" inputmode="numeric" placeholder="6-digit PIN code" class="pfre-form-control"></div>
                </div>
            </section>
        </div>
        <div class="flex flex-col-reverse gap-3 border-t border-gray-200 bg-gray-50 px-5 py-4 dark:border-gray-700 dark:bg-gray-800/70 sm:flex-row sm:justify-end sm:px-7">
            <a href="{{ route('inventory.properties.index') }}" class="pfre-btn-secondary">Cancel</a>
            <button type="submit" class="pfre-btn-primary">Save Property</button>
        </div>
    </form>
</div>
@endsection
@extends('layouts.app')
@section('title', 'Edit Property')
@section('content')
<div class="mx-auto max-w-4xl space-y-6">
    <x-page-header eyebrow="OMNI 360° · PROPERTY 360°" title="Edit Property" description="Update the property record while keeping its parent project as the source of shared location details." />
    <form method="POST" action="{{ route('inventory.properties.update',$property->id) }}" class="pfre-card space-y-5 p-5 sm:p-7">
        @csrf @method('PATCH')
        @if($errors->any())<div role="alert" class="rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300"><ul class="list-inside list-disc">@foreach($errors->all() as $error)<li>{{ $error }}</li>@endforeach</ul></div>@endif
        <div><label class="pfre-form-label" for="name">Property title *</label><input class="pfre-form-control" id="name" name="name" required value="{{ old('name',$property->title) }}"></div>
        <div class="grid gap-4 sm:grid-cols-2">
            <div><label class="pfre-form-label" for="type">Property type *</label><select class="pfre-form-control" id="type" name="type">@foreach(['flat_apartment'=>'Apartment / Flat','shop'=>'Shop','office'=>'Office','plot'=>'Plot','villa'=>'Villa'] as $k=>$v)<option value="{{ $k }}" @selected(old('type',$property->property_type)===$k)>{{ $v }}</option>@endforeach</select></div>
            <div><label class="pfre-form-label" for="intent">Requirement *</label><select class="pfre-form-control" id="intent" name="intent">@foreach(['buy'=>'Sale / Buy','rent'=>'Rent','commercial'=>'Commercial','lease'=>'Lease'] as $k=>$v)<option value="{{ $k }}" @selected(old('intent',$property->intent)===$k)>{{ $v }}</option>@endforeach</select></div>
            <div><label class="pfre-form-label" for="price">Price (₹)</label><input class="pfre-form-control" id="price" name="price" type="number" min="0" step="0.01" value="{{ old('price',$property->price_numeric) }}"></div>
            <div><label class="pfre-form-label" for="project_id">Parent project *</label><select class="pfre-form-control" id="project_id" name="project_id" required>@foreach($projects as $project)<option value="{{ $project->id }}" @selected(old('project_id',$property->project_id)===$project->id)>{{ $project->name }} — {{ $project->district ?: 'District not recorded' }}</option>@endforeach</select></div>
        </div>
        <div class="grid gap-4 sm:grid-cols-3">
            <div><label class="pfre-form-label" for="building_id">Building / Wing</label><select class="pfre-form-control" id="building_id" name="building_id"><option value="">Not specified</option>@foreach($buildings as $building)<option value="{{ $building->id }}" @selected((string)old('building_id',$property->building_id)===(string)$building->id)>{{ $building->building_name }}</option>@endforeach</select></div>
            <div><label class="pfre-form-label" for="floor_id">Floor</label><select class="pfre-form-control" id="floor_id" name="floor_id"><option value="">Not specified</option>@foreach($floors as $floor)<option value="{{ $floor->id }}" @selected((string)old('floor_id',$property->floor_id)===(string)$floor->id)>{{ $floor->floor_label }}</option>@endforeach</select></div>
            <div><label class="pfre-form-label" for="unit_configuration_id">Unit configuration</label><select class="pfre-form-control" id="unit_configuration_id" name="unit_configuration_id"><option value="">Not specified</option>@foreach($configurations as $configuration)<option value="{{ $configuration->id }}" @selected((string)old('unit_configuration_id',$property->unit_configuration_id)===(string)$configuration->id)>{{ $configuration->configuration_name }}{{ $configuration->series_label ? ' · '.$configuration->series_label : '' }}{{ $configuration->bedroom_count !== null ? ' · '.$configuration->bedroom_count.' BHK' : '' }}</option>@endforeach</select></div>
        </div>
        <div><label class="pfre-form-label" for="address">Unit-specific address / flat number</label><textarea class="pfre-form-control" id="address" name="address" rows="2">{{ old('address',$property->address) }}</textarea><p class="mt-1 text-xs text-gray-500">Project district, taluka, village, locality and postal address remain inherited from the selected project.</p></div>
        <div class="flex gap-3 border-t pt-5"><button class="pfre-btn-primary" type="submit">Save Changes</button><a class="pfre-btn-secondary" href="{{ route('inventory.properties.show',$property->id) }}">Cancel</a></div>
    </form>
</div>
@endsection

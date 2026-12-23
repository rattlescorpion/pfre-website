@extends('layouts.app')
@section('title', $property->title)
@section('content')
<div class="pfre-page space-y-6">
    <x-page-header eyebrow="OMNI 360° · PROPERTY 360°" :title="$property->title" description="Property record with its parent project and inherited administrative location.">
        <a class="pfre-btn-primary" href="{{ route('inventory.properties.edit',$property->id) }}">Edit Property</a>
    </x-page-header>
    <section class="pfre-card p-5 sm:p-7"><dl class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        @foreach(['property_type'=>'Property type','intent'=>'Requirement','price_display'=>'Price','project_name'=>'Parent project','display_locality'=>'Locality','display_district'=>'District','display_taluka'=>'Taluka','display_village'=>'Village','project_city'=>'City','project_state'=>'State','project_postal_code'=>'PIN code','building_id'=>'Building ID','floor_id'=>'Floor ID','unit_configuration_id'=>'Unit configuration ID','flat_number'=>'Unit number'] as $field=>$label)
            <div><dt class="text-xs font-semibold text-gray-500">{{ $label }}</dt><dd class="mt-1 text-sm font-medium">{{ data_get($property,$field) ?: '—' }}</dd></div>
        @endforeach
        <div class="sm:col-span-2 lg:col-span-3"><dt class="text-xs font-semibold text-gray-500">Unit-specific address</dt><dd class="mt-1 whitespace-pre-line text-sm">{{ $property->address ?: '—' }}</dd></div>
    </dl></section>
    <div class="flex flex-wrap gap-3"><a class="pfre-btn-secondary" href="{{ route('inventory.properties.index') }}">Back to Properties</a><form method="POST" action="{{ route('inventory.properties.archive',$property->id) }}" onsubmit="return confirm('Archive this property? Its record and history will be retained.')">@csrf @method('DELETE')<button class="pfre-btn-secondary" type="submit">Archive Property</button></form></div>
</div>
@endsection

@extends('layouts.app')
@section('title', $project ? 'Edit Project' : 'Add Project')
@section('content')
<div class="mx-auto max-w-5xl space-y-6">
    <x-page-header eyebrow="OMNI 360° · PROJECT REGISTER" :title="$project ? 'Edit Project' : 'Add Project'" description="Store the parent project once. Properties inherit its administrative location." />
    <form method="POST" action="{{ $project ? route('inventory.projects.update',$project->id) : route('inventory.projects.store') }}" class="pfre-card space-y-6 p-5 sm:p-7">
        @csrf @if($project) @method('PATCH') @endif
        @if($errors->any())<div role="alert" class="rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300"><ul class="list-inside list-disc">@foreach($errors->all() as $error)<li>{{ $error }}</li>@endforeach</ul></div>@endif
        <section class="space-y-4"><h2 class="pfre-section-title">Project identity</h2>
            <div><label class="pfre-form-label" for="name">Project name *</label><input class="pfre-form-control" id="name" name="name" required maxlength="255" value="{{ old('name',$project->name ?? '') }}"></div>
            <div class="grid gap-4 sm:grid-cols-2">
                <div><label class="pfre-form-label" for="project_type">Project type *</label><select class="pfre-form-control" id="project_type" name="project_type" required>@foreach(['residential'=>'Residential','commercial'=>'Commercial','mixed'=>'Mixed use'] as $k=>$v)<option value="{{ $k }}" @selected(old('project_type',$project->project_type ?? 'residential')===$k)>{{ $v }}</option>@endforeach</select></div>
                <div><label class="pfre-form-label" for="project_status">Status</label><select class="pfre-form-control" id="project_status" name="project_status">@foreach($statuses as $k=>$v)<option value="{{ $k }}" @selected(old('project_status',$project->project_status ?? 'unknown')===$k)>{{ $v }}</option>@endforeach</select></div>
                <div><label class="pfre-form-label" for="developer_name">Developer / Builder</label><input class="pfre-form-control" id="developer_name" name="developer_name" value="{{ old('developer_name',$project->developer_name ?? '') }}"></div>
                <div class="sm:col-span-2"><input type="hidden" name="property_types_present" value="1"><span class="pfre-form-label">Property types</span><div class="mt-2 flex flex-wrap gap-4">@foreach(['apartment'=>'Apartment','shop'=>'Shop','office'=>'Office','plot'=>'Plot','villa'=>'Villa','row_house'=>'Row house','other'=>'Other'] as $k=>$v)<label class="inline-flex items-center gap-2 text-sm"><input type="checkbox" name="property_types[]" value="{{ $k }}" @checked(in_array($k,old('property_types',$project->property_types ?? []),true))>{{ $v }}</label>@endforeach</div></div>
                <div><label class="pfre-form-label" for="project_rera_id">MahaRERA project registration</label><input class="pfre-form-control" id="project_rera_id" name="project_rera_id" value="{{ old('project_rera_id',$project->project_rera_id ?? '') }}"></div>
            </div>
        </section>
        <section class="space-y-4"><h2 class="pfre-section-title">Project location</h2>
            <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            @foreach(['road'=>'Road','locality'=>'Locality','area_name'=>'Area name','city'=>'City','district'=>'District','taluka'=>'Taluka','village'=>'Village','state'=>'State','country'=>'Country','police_station'=>'Police station','post_office'=>'Post office','postal_code'=>'PIN code','landmark'=>'Landmark'] as $field=>$label)
                <div><label class="pfre-form-label" for="{{ $field }}">{{ $label }}</label><input class="pfre-form-control" id="{{ $field }}" name="{{ $field }}" value="{{ old($field,$project->$field ?? (in_array($field,['city','state','country'],true)?['city'=>'Mumbai','state'=>'Maharashtra','country'=>'India'][$field]:'')) }}"></div>
            @endforeach
            </div>
            <div><label class="pfre-form-label" for="full_address">Full project address</label><textarea class="pfre-form-control" id="full_address" name="full_address" rows="2">{{ old('full_address',$project->full_address ?? '') }}</textarea></div>
        </section>
        <section class="space-y-4"><h2 class="pfre-section-title">Society and land details</h2>
            <div class="grid gap-4 sm:grid-cols-2"><div><label class="pfre-form-label" for="society_name">Society name</label><input class="pfre-form-control" id="society_name" name="society_name" value="{{ old('society_name',$project->society_name ?? '') }}"></div><div><label class="pfre-form-label" for="default_building_name">Default building / wing</label><input class="pfre-form-control" id="default_building_name" name="default_building_name" value="{{ old('default_building_name',$project->default_building_name ?? '') }}"></div><div><label class="pfre-form-label" for="land_area">Land area</label><input class="pfre-form-control" id="land_area" name="land_area" type="number" min="0" step="0.01" value="{{ old('land_area',$project->land_area ?? '') }}"></div><div><label class="pfre-form-label" for="land_area_unit">Land area unit</label><input class="pfre-form-control" id="land_area_unit" name="land_area_unit" value="{{ old('land_area_unit',$project->land_area_unit ?? 'sq_ft') }}"></div></div>
            <label class="inline-flex items-center gap-2 text-sm"><input type="checkbox" name="society_formed" value="1" @checked(old('society_formed',$project->society_formed ?? false))> Society formed</label>
        </section>
        <section class="space-y-4"><h2 class="pfre-section-title">Additional information</h2><div><label class="pfre-form-label" for="description">Description</label><textarea class="pfre-form-control" id="description" name="description" rows="3">{{ old('description',$project->description ?? '') }}</textarea></div><div><label class="pfre-form-label" for="notes">Internal notes</label><textarea class="pfre-form-control" id="notes" name="notes" rows="3">{{ old('notes',$project->notes ?? '') }}</textarea></div></section>
        <div class="flex flex-wrap gap-3 border-t border-gray-100 pt-5 dark:border-gray-700"><button class="pfre-btn-primary" type="submit">{{ $project ? 'Save Changes' : 'Create Project' }}</button><a class="pfre-btn-secondary" href="{{ $project ? route('inventory.projects.show',$project->id) : route('inventory.projects.index') }}">Cancel</a></div>
    </form>
</div>
@endsection

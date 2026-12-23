@extends('layouts.app')
@section('title', $project->name)
@section('content')
<div class="pfre-page space-y-6">
    <x-page-header eyebrow="OMNI 360° · PROJECT 360°" :title="$project->name" description="Parent project record and shared location source.">
        <a class="pfre-btn-primary" href="{{ route('inventory.projects.edit',$project->id) }}">Edit Project</a>
    </x-page-header>
    <div class="grid gap-4 sm:grid-cols-3"><div class="pfre-card p-5"><p class="text-xs text-gray-500">Properties linked</p><p class="mt-2 text-2xl font-bold">{{ $propertyCount }}</p></div><div class="pfre-card p-5"><p class="text-xs text-gray-500">Project status</p><p class="mt-2 text-lg font-semibold capitalize">{{ str_replace('_',' ',$project->project_status) }}</p></div><div class="pfre-card p-5"><p class="text-xs text-gray-500">MahaRERA</p><p class="mt-2 text-lg font-semibold">{{ $project->project_rera_id ?: 'Not recorded' }}</p></div></div>
    <section class="pfre-card p-5 sm:p-7"><h2 class="pfre-section-title">Project information</h2><dl class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">@foreach(['project_type'=>'Type','developer_name'=>'Developer','society_name'=>'Society','default_building_name'=>'Default building','road'=>'Road','locality'=>'Locality','area_name'=>'Area','district'=>'District','taluka'=>'Taluka','village'=>'Village','city'=>'City','state'=>'State','postal_code'=>'PIN code','full_address'=>'Full address','land_area'=>'Land area'] as $field=>$label)<div><dt class="text-xs font-semibold text-gray-500">{{ $label }}</dt><dd class="mt-1 text-sm font-medium">{{ $project->$field ?: '—' }}</dd></div>@endforeach</dl>@if($project->description)<div class="mt-6 border-t pt-4"><h3 class="font-semibold">Description</h3><p class="mt-2 whitespace-pre-line text-sm text-gray-600 dark:text-gray-300">{{ $project->description }}</p></div>@endif</section>
    <div class="flex flex-wrap gap-3"><a class="pfre-btn-secondary" href="{{ route('inventory.projects.index') }}">Back to Projects</a><a class="pfre-btn-secondary" href="{{ route('inventory.properties.create',['project_id'=>$project->id]) }}">Add Property to Project</a>
    @if($project->project_status!=='archived')<form method="POST" action="{{ route('inventory.projects.archive',$project->id) }}" onsubmit="return confirm('Archive this project? Existing properties and history will be retained.')">@csrf @method('DELETE')<button class="pfre-btn-secondary" type="submit">Archive Project</button></form>@endif</div>
</div>
@endsection

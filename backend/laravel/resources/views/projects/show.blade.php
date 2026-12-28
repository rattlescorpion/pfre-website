@extends('layouts.app')
@section('title', $project->name)
@section('content')
<div class="pfre-page space-y-6">
    <x-page-header eyebrow="OMNI 360° · PROJECT 360°" :title="$project->name" description="Parent project record and shared location source.">
        <a class="pfre-btn-primary" href="{{ route('inventory.projects.edit',$project->id) }}">Edit Project</a>
    </x-page-header>
    <div class="grid gap-4 sm:grid-cols-3"><div class="pfre-card p-5"><p class="text-xs text-gray-500">Properties linked</p><p class="mt-2 text-2xl font-bold">{{ $propertyCount }}</p></div><div class="pfre-card p-5"><p class="text-xs text-gray-500">Project status</p><p class="mt-2 text-lg font-semibold capitalize">{{ str_replace('_',' ',$project->project_status) }}</p></div><div class="pfre-card p-5"><p class="text-xs text-gray-500">MahaRERA</p><p class="mt-2 text-lg font-semibold">{{ $project->project_rera_id ?: 'Not recorded' }}</p></div></div>
    <section class="pfre-card p-5 sm:p-7"><h2 class="pfre-section-title">Project information</h2><dl class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">@foreach(['project_type'=>'Type','developer_name'=>'Developer','society_name'=>'Society','default_building_name'=>'Default building','road'=>'Road','locality'=>'Locality','area_name'=>'Area','district'=>'District','taluka'=>'Taluka','village'=>'Village','city'=>'City','state'=>'State','postal_code'=>'PIN code','full_address'=>'Full address','land_area'=>'Land area'] as $field=>$label)<div><dt class="text-xs font-semibold text-gray-500">{{ $label }}</dt><dd class="mt-1 text-sm font-medium">{{ $project->$field ?: '—' }}</dd></div>@endforeach</dl>@if($project->description)<div class="mt-6 border-t pt-4"><h3 class="font-semibold">Description</h3><p class="mt-2 whitespace-pre-line text-sm text-gray-600 dark:text-gray-300">{{ $project->description }}</p></div>@endif</section>
    <section class="pfre-card space-y-5 p-5 sm:p-6">
        <div><h2 class="text-lg font-bold text-gray-900 dark:text-white">Companies and project roles</h2><p class="mt-1 text-sm text-gray-500">Link existing Companies 360° records as promoter, developer, landowner or project partner. Company records are not duplicated.</p></div>
        @if($companies->isNotEmpty())
            <form method="POST" action="{{ route('inventory.projects.companies.store',$project->id) }}" class="grid gap-3 rounded-xl bg-gray-50 p-4 dark:bg-gray-800 sm:grid-cols-2 lg:grid-cols-4">
                @csrf
                <div class="sm:col-span-2"><label class="pfre-form-label" for="company_id">Company *</label><select class="pfre-form-control" id="company_id" name="company_id" required><option value="">Select company</option>@foreach($companies as $company)<option value="{{ $company->id }}" @selected(old('company_id')===$company->id)>{{ $company->legal_name }}{{ $company->trade_name ? ' · '.$company->trade_name : '' }}</option>@endforeach</select></div>
                <div><label class="pfre-form-label" for="relationship_type">Relationship *</label><select class="pfre-form-control" id="relationship_type" name="relationship_type" required>@foreach(['promoter'=>'Promoter','developer'=>'Developer / Builder','landowner'=>'Landowner','joint_venture_partner'=>'Joint venture partner','contractor'=>'Contractor','architect'=>'Architect','consultant'=>'Consultant','sales_partner'=>'Sales partner','other'=>'Other'] as $key=>$label)<option value="{{ $key }}" @selected(old('relationship_type','developer')===$key)>{{ $label }}</option>@endforeach</select></div>
                <div><label class="pfre-form-label" for="verification_status">Verification</label><select class="pfre-form-control" id="verification_status" name="verification_status">@foreach(['unverified'=>'Unverified','reported'=>'Reported','document_verified'=>'Document verified','government_record_verified'=>'Government record verified','disputed'=>'Disputed'] as $key=>$label)<option value="{{ $key }}" @selected(old('verification_status','unverified')===$key)>{{ $label }}</option>@endforeach</select></div>
                <div><label class="pfre-form-label" for="valid_from">Valid from</label><input class="pfre-form-control" id="valid_from" type="date" name="valid_from" value="{{ old('valid_from') }}"></div>
                <div><label class="pfre-form-label" for="valid_to">Valid to</label><input class="pfre-form-control" id="valid_to" type="date" name="valid_to" value="{{ old('valid_to') }}"></div>
                <div><label class="pfre-form-label" for="source_reference">Source reference</label><input class="pfre-form-control" id="source_reference" name="source_reference" maxlength="255" value="{{ old('source_reference') }}"></div>
                <div class="flex items-center gap-2 pt-6"><input id="is_primary_promoter" name="is_primary_promoter" type="checkbox" value="1" @checked(old('is_primary_promoter'))><label for="is_primary_promoter" class="text-sm">Primary promoter</label></div>
                <div class="sm:col-span-3"><label class="pfre-form-label" for="company_link_notes">Notes</label><input class="pfre-form-control" id="company_link_notes" name="notes" maxlength="5000" value="{{ old('notes') }}"></div>
                <div class="flex items-end"><button class="pfre-btn-primary w-full" type="submit">Link Company</button></div>
            </form>
        @else
            <p class="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">No active company records are available in this organisation yet. Create a company in Companies 360° before linking it here.</p>
        @endif
        @if($errors->any())<div role="alert" class="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300"><ul class="list-inside list-disc">@foreach($errors->all() as $error)<li>{{ $error }}</li>@endforeach</ul></div>@endif
        <div class="space-y-3">
            @forelse($companyLinks as $link)
                <div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                    <div class="min-w-0"><p class="font-semibold text-gray-900 dark:text-white">{{ $link->legal_name }} @if($link->is_primary_promoter)<span class="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-800 dark:bg-blue-900 dark:text-blue-100">Primary promoter</span>@endif</p><p class="text-sm text-gray-500">{{ str_replace('_',' ',$link->relationship_type) }} · {{ str_replace('_',' ',$link->verification_status) }}@if($link->valid_from || $link->valid_to) · {{ $link->valid_from ?: '—' }} to {{ $link->valid_to ?: 'Current' }}@endif</p>@if($link->source_reference)<p class="text-xs text-gray-500">Source: {{ $link->source_reference }}</p>@endif</div>
                    <form method="POST" action="{{ route('inventory.projects.companies.archive',[$project->id,$link->id]) }}" onsubmit="return confirm('Archive this company relationship? The company record will remain unchanged.')">@csrf @method('DELETE')<button class="pfre-btn-secondary min-h-9 text-xs" type="submit">Remove relationship</button></form>
                </div>
            @empty
                <p class="text-sm text-gray-500">No company relationships linked to this project.</p>
            @endforelse
        </div>
    </section>
    <section class="pfre-card space-y-6 p-5 sm:p-6">
        <div><h2 class="text-lg font-bold text-gray-900 dark:text-white">Buildings, wings and floors</h2><p class="mt-1 text-sm text-gray-500">Create reusable building and floor records within this project. Property records can then link to these structures.</p></div>
        <form method="POST" action="{{ route('inventory.projects.buildings.store',$project->id) }}" class="grid gap-3 rounded-xl bg-gray-50 p-4 dark:bg-gray-800 sm:grid-cols-2 lg:grid-cols-4">
            @csrf
            <div><label class="pfre-form-label" for="building_name">Building / Wing name *</label><input class="pfre-form-control" id="building_name" name="building_name" required maxlength="255" placeholder="Tower A"></div>
            <div><label class="pfre-form-label" for="building_code">Code</label><input class="pfre-form-control" id="building_code" name="building_code" maxlength="80" placeholder="A"></div>
            <div><label class="pfre-form-label" for="building_type">Type</label><select class="pfre-form-control" id="building_type" name="building_type"><option value="tower">Tower</option><option value="wing">Wing</option><option value="block">Block</option><option value="phase">Phase</option><option value="other">Other</option></select></div>
            <div><label class="pfre-form-label" for="construction_status">Construction status</label><select class="pfre-form-control" id="construction_status" name="construction_status"><option value="unknown">Unknown</option><option value="planning">Planning</option><option value="upcoming">Upcoming</option><option value="under_construction">Under construction</option><option value="ready">Ready</option><option value="completed">Completed</option><option value="on_hold">On hold</option></select></div>
            <div><label class="pfre-form-label" for="total_floor_count">Total floors</label><input class="pfre-form-control" id="total_floor_count" name="total_floor_count" type="number" min="0" max="300"></div>
            <div class="flex items-center gap-2 pt-6"><input id="ground_floor_included" name="ground_floor_included" type="checkbox" value="1" checked><label for="ground_floor_included" class="text-sm">Ground floor included</label></div>
            <div class="sm:col-span-2"><label class="pfre-form-label" for="building_notes">Notes</label><input class="pfre-form-control" id="building_notes" name="notes" maxlength="5000"></div>
            <div class="flex items-end"><button class="pfre-btn-primary w-full" type="submit">Add Building / Wing</button></div>
        </form>
        <div class="space-y-4">
            @forelse($buildings as $building)
                <article class="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                    <div class="flex flex-wrap items-center justify-between gap-2"><div><h3 class="font-bold text-gray-900 dark:text-white">{{ $building->building_name }}</h3><p class="text-xs text-gray-500">{{ ucfirst($building->building_type) }} · {{ str_replace('_',' ',$building->construction_status) }} · {{ $building->total_floor_count ?? '—' }} floors</p></div><span class="text-xs text-gray-500">{{ $floors->where('building_id',$building->id)->count() }} registered floors</span><button type="button" class="pfre-btn-secondary min-h-9 text-xs" data-structure-lifecycle data-kind="archive" data-url="{{ url('/api/website/v1/buildings/'.$building->id.'/archive') }}">Archive building</button></div>
                    <details class="mt-3 rounded-lg bg-gray-50 p-3 dark:bg-gray-800"><summary class="cursor-pointer text-sm font-semibold">Edit building / wing</summary>
                        <form method="POST" action="{{ route('inventory.projects.buildings.update',[$project->id,$building->id]) }}" class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">@csrf @method('PATCH')
                            <div><label class="pfre-form-label">Name *</label><input class="pfre-form-control" name="building_name" required maxlength="255" value="{{ $building->building_name }}"></div>
                            <div><label class="pfre-form-label">Code</label><input class="pfre-form-control" name="building_code" maxlength="80" value="{{ $building->building_code }}"></div>
                            <div><label class="pfre-form-label">Type</label><select class="pfre-form-control" name="building_type">@foreach(['tower'=>'Tower','wing'=>'Wing','block'=>'Block','phase'=>'Phase','other'=>'Other'] as $key=>$label)<option value="{{ $key }}" @selected($building->building_type===$key)>{{ $label }}</option>@endforeach</select></div>
                            <div><label class="pfre-form-label">Construction status</label><select class="pfre-form-control" name="construction_status">@foreach(['unknown'=>'Unknown','planning'=>'Planning','upcoming'=>'Upcoming','under_construction'=>'Under construction','ready'=>'Ready','completed'=>'Completed','on_hold'=>'On hold'] as $key=>$label)<option value="{{ $key }}" @selected($building->construction_status===$key)>{{ $label }}</option>@endforeach</select></div>
                            <div><label class="pfre-form-label">Total floors</label><input class="pfre-form-control" name="total_floor_count" type="number" min="0" max="300" value="{{ $building->total_floor_count }}"></div>
                            <div class="flex items-center gap-2 pt-6"><input name="ground_floor_included" type="checkbox" value="1" @checked($building->ground_floor_included)><span class="text-sm">Ground floor included</span></div>
                            <div class="sm:col-span-2"><label class="pfre-form-label">Notes</label><input class="pfre-form-control" name="notes" maxlength="5000" value="{{ $building->notes }}"></div>
                            <div class="flex items-end"><button class="pfre-btn-secondary w-full" type="submit">Save building</button></div>
                        </form>
                    </details>
                    <form method="POST" action="{{ route('inventory.projects.floors.store',[$project->id,$building->id]) }}" class="mt-4 grid gap-3 sm:grid-cols-4">
                        @csrf
                        <div><label class="pfre-form-label" for="floor_label_{{ $building->id }}">Floor label *</label><input class="pfre-form-control" id="floor_label_{{ $building->id }}" name="floor_label" required maxlength="100" placeholder="Ground / 1st / 2nd"></div>
                        <div><label class="pfre-form-label" for="floor_number_{{ $building->id }}">Floor number</label><input class="pfre-form-control" id="floor_number_{{ $building->id }}" name="floor_number" type="number" min="-10" max="300"></div>
                        <div><label class="pfre-form-label" for="floor_type_{{ $building->id }}">Floor type</label><select class="pfre-form-control" id="floor_type_{{ $building->id }}" name="floor_type"><option value="habitable">Habitable</option><option value="basement">Basement</option><option value="ground">Ground</option><option value="podium">Podium</option><option value="terrace">Terrace</option><option value="mechanical">Mechanical</option><option value="amenity">Amenity</option><option value="other">Other</option></select></div>
                        <div class="flex items-end"><button class="pfre-btn-secondary w-full" type="submit">Add Floor</button></div>
                    </form>
                    <div class="mt-3 space-y-2">@foreach($floors->where('building_id',$building->id) as $floor)
                        <details class="rounded-lg border border-gray-200 p-3 dark:border-gray-700"><summary class="cursor-pointer text-sm font-medium">{{ $floor->floor_label }} · {{ str_replace('_',' ',$floor->floor_type) }} — Edit</summary><div class="mt-2 flex flex-wrap items-center gap-2"><button type="button" class="pfre-btn-secondary min-h-9 text-xs" data-structure-lifecycle data-kind="archive" data-url="{{ url('/api/website/v1/floors/'.$floor->id.'/archive') }}">Archive floor</button></div>
                            <form method="POST" action="{{ route('inventory.projects.floors.update',[$project->id,$building->id,$floor->id]) }}" class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">@csrf @method('PATCH')
                                <div><label class="pfre-form-label">Floor label *</label><input class="pfre-form-control" name="floor_label" required maxlength="100" value="{{ $floor->floor_label }}"></div>
                                <div><label class="pfre-form-label">Floor number</label><input class="pfre-form-control" name="floor_number" type="number" min="-10" max="300" value="{{ $floor->floor_number }}"></div>
                                <div><label class="pfre-form-label">Floor type</label><select class="pfre-form-control" name="floor_type">@foreach(['basement'=>'Basement','ground'=>'Ground','podium'=>'Podium','habitable'=>'Habitable','terrace'=>'Terrace','mechanical'=>'Mechanical','amenity'=>'Amenity','other'=>'Other'] as $key=>$label)<option value="{{ $key }}" @selected($floor->floor_type===$key)>{{ $label }}</option>@endforeach</select></div>
                                <div class="flex items-center gap-2 pt-6"><input name="is_habitable" type="checkbox" value="1" @checked($floor->is_habitable)><span class="text-sm">Habitable</span></div>
                                <div class="sm:col-span-2 lg:col-span-4"><label class="pfre-form-label">Notes</label><input class="pfre-form-control" name="notes" maxlength="5000" value="{{ $floor->notes }}"></div>
                                <div><button class="pfre-btn-secondary" type="submit">Save floor</button></div>
                            </form>
                        </details>
                    @endforeach</div>
                </article>
            @empty <p class="text-sm text-gray-500">No buildings or wings recorded yet.</p> @endforelse
        </div>
    </section>
    <section class="pfre-card space-y-5 p-5 sm:p-6">
        <div><h2 class="text-lg font-bold text-gray-900 dark:text-white">Unit configurations</h2><p class="mt-1 text-sm text-gray-500">Define unit types and their carpet-area and price ranges. Configurations are constrained to this project and selected building/floor.</p></div>
        <form method="POST" action="{{ route('inventory.projects.unit-configurations.store',$project->id) }}" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            @csrf
            <div><label class="pfre-form-label" for="configuration_name">Configuration name *</label><input class="pfre-form-control" id="configuration_name" name="configuration_name" required maxlength="160" placeholder="2 BHK"></div>
            <div><label class="pfre-form-label" for="configuration_code">Code</label><input class="pfre-form-control" id="configuration_code" name="configuration_code" maxlength="80"></div>
            <div><label class="pfre-form-label" for="series_label">Series / stack</label><input class="pfre-form-control" id="series_label" name="series_label" maxlength="120"></div>
            <div><label class="pfre-form-label" for="bedroom_count">Bedroom count</label><input class="pfre-form-control" id="bedroom_count" name="bedroom_count" type="number" min="0" max="20" step="0.5"></div>
            <div><label class="pfre-form-label" for="configuration_building_id">Building</label><select class="pfre-form-control" id="configuration_building_id" name="building_id"><option value="">Any building</option>@foreach($buildings as $building)<option value="{{ $building->id }}">{{ $building->building_name }}</option>@endforeach</select></div>
            <div><label class="pfre-form-label" for="configuration_floor_id">Floor</label><select class="pfre-form-control" id="configuration_floor_id" name="floor_id"><option value="">Any floor</option>@foreach($floors as $floor)<option value="{{ $floor->id }}">{{ $floor->floor_label }}</option>@endforeach</select></div>
            <div><label class="pfre-form-label" for="carpet_area_min">Carpet area min</label><input class="pfre-form-control" id="carpet_area_min" name="carpet_area_min" type="number" min="0" step="0.01"></div>
            <div><label class="pfre-form-label" for="carpet_area_max">Carpet area max</label><input class="pfre-form-control" id="carpet_area_max" name="carpet_area_max" type="number" min="0" step="0.01"></div>
            <div><label class="pfre-form-label" for="area_unit">Area unit</label><select class="pfre-form-control" id="area_unit" name="area_unit"><option value="sq_ft">Sq. ft.</option><option value="sq_m">Sq. m.</option><option value="sq_yd">Sq. yd.</option></select></div>
            <div><label class="pfre-form-label" for="price_min">Price min (INR)</label><input class="pfre-form-control" id="price_min" name="price_min" type="number" min="0" step="1"></div>
            <div><label class="pfre-form-label" for="price_max">Price max (INR)</label><input class="pfre-form-control" id="price_max" name="price_max" type="number" min="0" step="1"></div>
            <div><label class="pfre-form-label" for="availability_status">Availability</label><select class="pfre-form-control" id="availability_status" name="availability_status"><option value="unknown">Unknown</option><option value="available">Available</option><option value="limited">Limited</option><option value="sold_out">Sold out</option><option value="not_launched">Not launched</option><option value="on_hold">On hold</option></select></div>
            <div class="sm:col-span-2 lg:col-span-4"><label class="pfre-form-label" for="configuration_notes">Notes</label><textarea class="pfre-form-control" id="configuration_notes" name="notes" rows="2"></textarea></div>
            <div class="sm:col-span-2 lg:col-span-4"><button class="pfre-btn-primary" type="submit">Add Unit Configuration</button></div>
        </form>
        <div class="overflow-x-auto"><table class="min-w-full text-sm"><thead><tr class="border-b text-left text-xs uppercase text-gray-500"><th class="px-3 py-2">Configuration</th><th class="px-3 py-2">Bedrooms</th><th class="px-3 py-2">Carpet area</th><th class="px-3 py-2">Price range</th><th class="px-3 py-2">Availability</th><th class="px-3 py-2">Actions</th></tr></thead><tbody>@forelse($configurations as $configuration)<tr class="border-b border-gray-100 dark:border-gray-700"><td class="px-3 py-3 font-semibold">{{ $configuration->configuration_name }}</td><td class="px-3 py-3">{{ $configuration->bedroom_count ?? '—' }}</td><td class="px-3 py-3">{{ $configuration->carpet_area_min ?? '—' }} – {{ $configuration->carpet_area_max ?? '—' }} {{ $configuration->area_unit }}</td><td class="px-3 py-3">{{ $configuration->price_min ?? '—' }} – {{ $configuration->price_max ?? '—' }}</td><td class="px-3 py-3">{{ str_replace('_',' ',$configuration->availability_status) }}</td><td class="px-3 py-3"><button type="button" class="pfre-btn-secondary mb-2 min-h-9 text-xs" data-structure-lifecycle data-kind="archive" data-url="{{ url('/api/website/v1/unit-configurations/'.$configuration->id.'/archive') }}">Archive</button><details><summary class="cursor-pointer text-primary-700">Edit</summary>
<form method="POST" action="{{ route('inventory.projects.unit-configurations.update',[$project->id,$configuration->id]) }}" class="mt-3 min-w-64 space-y-2">@csrf @method('PATCH')
<input class="pfre-form-control" name="configuration_name" required maxlength="160" value="{{ $configuration->configuration_name }}" aria-label="Configuration name">
<input class="pfre-form-control" name="configuration_code" maxlength="80" value="{{ $configuration->configuration_code }}" placeholder="Code">
<input class="pfre-form-control" name="series_label" maxlength="120" value="{{ $configuration->series_label }}" placeholder="Series">
<input class="pfre-form-control" name="bedroom_count" type="number" min="0" max="20" step="0.5" value="{{ $configuration->bedroom_count }}" placeholder="Bedrooms">
<select class="pfre-form-control" name="building_id"><option value="">Any building</option>@foreach($buildings as $building)<option value="{{ $building->id }}" @selected((string)$configuration->building_id===(string)$building->id)>{{ $building->building_name }}</option>@endforeach</select>
<select class="pfre-form-control" name="floor_id"><option value="">Any floor</option>@foreach($floors as $floor)<option value="{{ $floor->id }}" @selected((string)$configuration->floor_id===(string)$floor->id)>{{ $floor->floor_label }}</option>@endforeach</select>
<input class="pfre-form-control" name="carpet_area_min" type="number" min="0" step="0.01" value="{{ $configuration->carpet_area_min }}" placeholder="Carpet area min">
<input class="pfre-form-control" name="carpet_area_max" type="number" min="0" step="0.01" value="{{ $configuration->carpet_area_max }}" placeholder="Carpet area max">
<select class="pfre-form-control" name="area_unit">@foreach(['sq_ft'=>'Sq. ft.','sq_m'=>'Sq. m.','sq_yd'=>'Sq. yd.'] as $key=>$label)<option value="{{ $key }}" @selected($configuration->area_unit===$key)>{{ $label }}</option>@endforeach</select>
<input class="pfre-form-control" name="price_min" type="number" min="0" step="1" value="{{ $configuration->price_min }}" placeholder="Price min (INR)">
<input class="pfre-form-control" name="price_max" type="number" min="0" step="1" value="{{ $configuration->price_max }}" placeholder="Price max (INR)">
<select class="pfre-form-control" name="availability_status">@foreach(['unknown'=>'Unknown','available'=>'Available','limited'=>'Limited','sold_out'=>'Sold out','not_launched'=>'Not launched','on_hold'=>'On hold'] as $key=>$label)<option value="{{ $key }}" @selected($configuration->availability_status===$key)>{{ $label }}</option>@endforeach</select>
<textarea class="pfre-form-control" name="notes" rows="2" placeholder="Notes">{{ $configuration->notes }}</textarea>
<button class="pfre-btn-secondary" type="submit">Save configuration</button></form></details></td></tr>@empty<tr><td class="px-3 py-4 text-gray-500" colspan="6">No unit configurations recorded.</td></tr>@endforelse</tbody></table></div>
    </section>
    <section class="pfre-card space-y-4 p-5 sm:p-6">
        <div>
            <h2 class="text-lg font-bold text-gray-900 dark:text-white">Archived project structures</h2>
            <p class="mt-1 text-sm text-gray-500">Archived records remain available for audit history. Restore parent buildings before their floors or configurations.</p>
        </div>
        @if($archivedBuildings->isEmpty() && $archivedFloors->isEmpty() && $archivedConfigurations->isEmpty())
            <p class="text-sm text-gray-500">No archived buildings, floors or unit configurations.</p>
        @else
            @if($archivedBuildings->isNotEmpty())
                <div class="space-y-2"><h3 class="font-semibold">Buildings / wings</h3>
                    @foreach($archivedBuildings as $item)
                        <div class="flex flex-col gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between">
                            <div><p class="font-medium">{{ $item->building_name }}</p><p class="text-xs text-gray-500">Archived {{ \Illuminate\Support\Carbon::parse($item->archived_at)->timezone('Asia/Kolkata')->format('d M Y, h:i A') }} · {{ $item->archive_reason ?: 'No reason supplied' }}</p></div>
                            <button type="button" class="pfre-btn-secondary min-h-10" data-structure-lifecycle data-kind="restore" data-url="{{ url('/api/website/v1/buildings/'.$item->id.'/restore') }}">Restore building</button>
                        </div>
                    @endforeach
                </div>
            @endif
            @if($archivedFloors->isNotEmpty())
                <div class="space-y-2"><h3 class="font-semibold">Floors</h3>
                    @foreach($archivedFloors as $item)
                        <div class="flex flex-col gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between">
                            <div><p class="font-medium">{{ $item->floor_label }}</p><p class="text-xs text-gray-500">Building ID {{ $item->building_id }} · Archived {{ \Illuminate\Support\Carbon::parse($item->archived_at)->timezone('Asia/Kolkata')->format('d M Y, h:i A') }} · {{ $item->archive_reason ?: 'No reason supplied' }}</p></div>
                            <button type="button" class="pfre-btn-secondary min-h-10" data-structure-lifecycle data-kind="restore" data-url="{{ url('/api/website/v1/floors/'.$item->id.'/restore') }}">Restore floor</button>
                        </div>
                    @endforeach
                </div>
            @endif
            @if($archivedConfigurations->isNotEmpty())
                <div class="space-y-2"><h3 class="font-semibold">Unit configurations</h3>
                    @foreach($archivedConfigurations as $item)
                        <div class="flex flex-col gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between">
                            <div><p class="font-medium">{{ $item->configuration_name }}</p><p class="text-xs text-gray-500">Archived {{ \Illuminate\Support\Carbon::parse($item->archived_at)->timezone('Asia/Kolkata')->format('d M Y, h:i A') }} · {{ $item->archive_reason ?: 'No reason supplied' }}</p></div>
                            <button type="button" class="pfre-btn-secondary min-h-10" data-structure-lifecycle data-kind="restore" data-url="{{ url('/api/website/v1/unit-configurations/'.$item->id.'/restore') }}">Restore configuration</button>
                        </div>
                    @endforeach
                </div>
            @endif
        @endif
    </section>
    <section class="pfre-card p-5 sm:p-6">
        <h2 class="font-bold text-gray-900 dark:text-white">Project audit timeline</h2>
        <ol class="mt-4 space-y-4">
            @forelse ($timeline as $event)
                <li class="flex gap-3"><span class="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-primary-500"></span><div><p class="text-sm font-medium text-gray-800 dark:text-gray-200">{{ str_replace(['project.','_'],['',' '],$event->action_key) }}</p><p class="mt-1 text-xs text-gray-500">{{ \Illuminate\Support\Carbon::parse($event->created_at)->timezone('Asia/Kolkata')->format('d M Y, h:i A') }}</p></div></li>
            @empty <li class="text-sm text-gray-500">No project audit events recorded yet.</li> @endforelse
        </ol>
    </section>
    <div class="flex flex-wrap gap-3"><a class="pfre-btn-secondary" href="{{ route('inventory.projects.index') }}">Back to Projects</a><a class="pfre-btn-secondary" href="{{ route('inventory.properties.create',['project_id'=>$project->id]) }}">Add Property to Project</a>
    @if($project->project_status!=='archived')<form method="POST" action="{{ route('inventory.projects.archive',$project->id) }}" onsubmit="return confirm('Archive this project? Existing properties and history will be retained.')">@csrf @method('DELETE')<button class="pfre-btn-secondary" type="submit">Archive Project</button></form>@endif</div>
</div>
@push('scripts')
<script>
document.querySelectorAll('[data-structure-lifecycle]').forEach((button) => {
    button.addEventListener('click', async () => {
        const restore = button.dataset.kind === 'restore';
        if (!window.confirm(restore
            ? 'Restore this project structure record?'
            : 'Archive this structure? Active linked properties or children will block the operation.')) return;
        let reason = null;
        if (!restore) {
            reason = window.prompt('Archive reason (optional):', '');
            if (reason === null) return;
        }
        button.disabled = true;
        const originalText = button.textContent;
        button.textContent = restore ? 'Restoring…' : 'Archiving…';
        try {
            const response = await fetch(button.dataset.url, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                    'X-Requested-With': 'XMLHttpRequest'
                },
                body: JSON.stringify(restore ? {} : { reason })
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(payload.message || 'The structure change could not be completed.');
            window.location.reload();
        } catch (error) {
            window.alert(error.message || 'The structure change could not be completed.');
            button.disabled = false;
            button.textContent = originalText;
        }
    });
});
</script>
@endpush

@endsection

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
                <h2 class="pfre-section-title">Parent project &amp; unit address</h2>
                <div>
                    <label for="project_id" class="pfre-form-label">Project <span class="text-red-600">*</span></label>
                    <select id="project_id" name="project_id" required class="pfre-form-control">
                        <option value="">Select parent project</option>
                        @foreach ($projects as $project)
                            <option value="{{ $project->id }}" @selected(old('project_id', $defaultProjectId) === (string) $project->id)>{{ $project->name }} — {{ $project->district ?: 'District not recorded' }}{{ $project->taluka ? ' · '.$project->taluka : '' }}{{ $project->village ? ' · '.$project->village : '' }}</option>
                        @endforeach
                    </select>
                    @error('project_id')<p class="mt-1 text-sm text-red-600">{{ $message }}</p>@enderror
                    @if ($projects->isEmpty())
                        <p class="mt-2 text-sm text-amber-700">Create the Project 360 record first. A Property must belong to a Project.</p>
                    @endif
                </div>
                <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div>
                        <label for="building_id" class="pfre-form-label">Building / Wing</label>
                        <select id="building_id" name="building_id" class="pfre-form-control">
                            <option value="">Not specified</option>
                            @foreach ($buildings as $building)
                                <option value="{{ $building->id }}" data-project-id="{{ $building->project_id }}" @selected((string) old('building_id') === (string) $building->id)>{{ $building->building_name }}{{ $building->building_type === 'wing' ? ' (Wing)' : '' }}</option>
                            @endforeach
                        </select>
                        @error('building_id')<p class="mt-1 text-sm text-red-600">{{ $message }}</p>@enderror
                    </div>
                    <div>
                        <label for="floor_id" class="pfre-form-label">Floor</label>
                        <select id="floor_id" name="floor_id" class="pfre-form-control">
                            <option value="">Not specified</option>
                            @foreach ($floors as $floor)
                                <option value="{{ $floor->id }}" data-building-id="{{ $floor->building_id }}" @selected((string) old('floor_id') === (string) $floor->id)>{{ $floor->floor_label }}</option>
                            @endforeach
                        </select>
                        @error('floor_id')<p class="mt-1 text-sm text-red-600">{{ $message }}</p>@enderror
                    </div>
                    <div class="sm:col-span-2">
                        <label for="unit_configuration_id" class="pfre-form-label">Unit configuration / BHK series</label>
                        <select id="unit_configuration_id" name="unit_configuration_id" class="pfre-form-control">
                            <option value="">Not specified</option>
                            @foreach ($configurations as $configuration)
                                <option value="{{ $configuration->id }}" data-project-id="{{ $configuration->project_id }}" data-building-id="{{ $configuration->building_id ?? '' }}" data-floor-id="{{ $configuration->floor_id ?? '' }}" @selected((string) old('unit_configuration_id') === (string) $configuration->id)>{{ $configuration->configuration_name }}{{ $configuration->series_label ? ' · '.$configuration->series_label : '' }}{{ $configuration->bedroom_count !== null ? ' · '.$configuration->bedroom_count.' BHK' : '' }}</option>
                            @endforeach
                        </select>
                        @error('unit_configuration_id')<p class="mt-1 text-sm text-red-600">{{ $message }}</p>@enderror
                        <p class="mt-1 text-xs text-gray-500">These are optional links. The Project 360 structure remains the source of building, floor and configuration records.</p>
                    </div>
                </div>
                <div id="project-location-preview" class="rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200" aria-live="polite">
                    Select a project to display its shared location details here.
                </div>
                <div>
                    <label for="address" class="pfre-form-label">Property / unit-specific address details</label>
                    <textarea id="address" name="address" rows="2" maxlength="2000" placeholder="Flat / shop / office number or other unit-specific detail" class="pfre-form-control">{{ old('address') }}</textarea>
                    <p class="mt-1 text-xs text-gray-500">District, Taluka, Village, locality and project address are inherited from Project 360 and are not entered again here.</p>
                </div>
            </section>
            <script>
                (() => {
                    const projects = @json($projects->keyBy('id'));
                    const picker = document.getElementById('project_id');
                    const buildingPicker = document.getElementById('building_id');
                    const floorPicker = document.getElementById('floor_id');
                    const configurationPicker = document.getElementById('unit_configuration_id');
                    const preview = document.getElementById('project-location-preview');
                    const filterOptions = (select, predicate) => {
                        Array.from(select.options).forEach(option => {
                            if (!option.value) return;
                            const visible = predicate(option);
                            option.hidden = !visible;
                            option.disabled = !visible;
                            if (!visible && option.selected) select.value = '';
                        });
                    };
                    const filterStructure = () => {
                        const projectId = picker.value;
                        filterOptions(buildingPicker, option => option.dataset.projectId === projectId);
                        const buildingId = buildingPicker.value;
                        filterOptions(floorPicker, option => option.dataset.buildingId === buildingId && Boolean(buildingId));
                        const floorId = floorPicker.value;
                        filterOptions(configurationPicker, option =>
                            option.dataset.projectId === projectId &&
                            (!option.dataset.buildingId || option.dataset.buildingId === buildingId) &&
                            (!option.dataset.floorId || option.dataset.floorId === floorId)
                        );
                    };
                    const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[ch]));
                    const render = () => {
                        const project = projects[picker.value];
                        if (!project) { preview.textContent = 'Select a project to display its shared location details here.'; return; }
                        const fields = [
                            ['District', project.district], ['Taluka', project.taluka], ['Village', project.village],
                            ['Locality / Area', project.locality], ['City', project.city], ['State', project.state],
                            ['PIN Code', project.postal_code], ['Project Address', project.full_address]
                        ];
                        preview.innerHTML = '<div class="font-semibold mb-2">Inherited Project Location</div><dl class="grid grid-cols-1 sm:grid-cols-2 gap-2">' +
                            fields.map(([label,value]) => '<div><dt class="text-xs opacity-70">'+esc(label)+'</dt><dd class="font-medium">'+(value ? esc(value) : 'Not recorded in Project 360')+'</dd></div>').join('') +
                            '</dl>';
                    };
                    picker.addEventListener('change', () => { buildingPicker.value = ''; floorPicker.value = ''; configurationPicker.value = ''; filterStructure(); render(); });
                    buildingPicker.addEventListener('change', () => { floorPicker.value = ''; configurationPicker.value = ''; filterStructure(); });
                    floorPicker.addEventListener('change', () => { configurationPicker.value = ''; filterStructure(); });
                    filterStructure();
                    render();
                })();
            </script>
        </div>
        <div class="flex flex-col-reverse gap-3 border-t border-gray-200 bg-gray-50 px-5 py-4 dark:border-gray-700 dark:bg-gray-800/70 sm:flex-row sm:justify-end sm:px-7">
            <a href="{{ route('inventory.properties.index') }}" class="pfre-btn-secondary">Cancel</a>
            <button type="submit" class="pfre-btn-primary">Save Property</button>
        </div>
    </form>
</div>
@endsection
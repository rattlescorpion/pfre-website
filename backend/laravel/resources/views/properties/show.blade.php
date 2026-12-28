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
    <section class="pfre-card space-y-5 p-5 sm:p-6">
        <div><h2 class="text-lg font-bold text-gray-900 dark:text-white">Area measurements</h2><p class="mt-1 text-sm text-gray-500">Record carpet, built-up, usable and other measurements with their basis, source and verification. New entries supersede the current value for that measurement type while preserving history.</p></div>
        @if($canManageMeasurements)
            <form data-property-measurement method="POST" action="{{ route('api.website.properties.measurements.store',$property->id) }}" class="grid gap-3 rounded-xl bg-gray-50 p-4 dark:bg-gray-800 sm:grid-cols-2 lg:grid-cols-4">
                @csrf
                <div><label class="pfre-form-label" for="measurement_type">Measurement type *</label><select class="pfre-form-control" id="measurement_type" name="measurement_type" required>@foreach(['carpet'=>'Carpet','built_up'=>'Built-up','super_built_up'=>'Super built-up','usable'=>'Usable','plot'=>'Plot','mofa'=>'MOFA','builder'=>'Builder area','balcony'=>'Balcony','verandah'=>'Verandah','open_terrace'=>'Open terrace','garage'=>'Garage','common_area'=>'Common area','other'=>'Other'] as $key=>$label)<option value="{{ $key }}">{{ $label }}</option>@endforeach</select></div>
                <div><label class="pfre-form-label" for="area_value">Area *</label><input class="pfre-form-control" id="area_value" name="area_value" type="number" min="0.0001" step="0.0001" required></div>
                <div><label class="pfre-form-label" for="area_unit">Unit</label><select class="pfre-form-control" id="area_unit" name="area_unit">@foreach(['sq_ft'=>'Sq. ft.','sq_m'=>'Sq. m.','sq_yd'=>'Sq. yd.','acre'=>'Acre','hectare'=>'Hectare'] as $key=>$label)<option value="{{ $key }}" @selected($key==='sq_ft')>{{ $label }}</option>@endforeach</select></div>
                <div><label class="pfre-form-label" for="measurement_basis">Measurement basis</label><input class="pfre-form-control" id="measurement_basis" name="measurement_basis" maxlength="120" placeholder="RERA carpet / agreement"></div>
                <div><label class="pfre-form-label" for="measured_on">Measured on</label><input class="pfre-form-control" id="measured_on" name="measured_on" type="date"></div>
                <div><label class="pfre-form-label" for="measurement_source_type">Source</label><select class="pfre-form-control" id="measurement_source_type" name="source_type">@foreach(['user_reported'=>'User reported','builder_document'=>'Builder document','approved_plan'=>'Approved plan','maharera_record'=>'MahaRERA record','government_record'=>'Government record','survey'=>'Survey','valuation'=>'Valuation','other'=>'Other'] as $key=>$label)<option value="{{ $key }}">{{ $label }}</option>@endforeach</select></div>
                <div><label class="pfre-form-label" for="measurement_verification">Verification</label><select class="pfre-form-control" id="measurement_verification" name="verification_status">@foreach(['unverified'=>'Unverified','reported'=>'Reported','document_verified'=>'Document verified','government_record_verified'=>'Government record verified','professionally_measured'=>'Professionally measured','disputed'=>'Disputed'] as $key=>$label)<option value="{{ $key }}">{{ $label }}</option>@endforeach</select></div>
                <div><label class="pfre-form-label" for="measurement_source_reference">Source reference</label><input class="pfre-form-control" id="measurement_source_reference" name="source_reference" maxlength="500" placeholder="Document / plan reference"></div>
                <div class="sm:col-span-2 lg:col-span-4"><label class="pfre-form-label" for="measurement_notes">Notes</label><input class="pfre-form-control" id="measurement_notes" name="notes" maxlength="4000"></div>
                <div class="sm:col-span-2 lg:col-span-4"><button class="pfre-btn-primary" type="submit">Save measurement</button></div>
            </form>
        @endif
        <div class="space-y-3">
            @forelse($measurements->whereNull('superseded_at') as $measurement)
                <div class="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                    <div class="flex flex-wrap items-center justify-between gap-2"><p class="font-semibold text-gray-900 dark:text-white">{{ str_replace('_',' ',$measurement->measurement_type) }}: {{ rtrim(rtrim(number_format((float)$measurement->area_value,4,'.',','),'0'),'.') }} {{ str_replace('_',' ',$measurement->area_unit) }}</p><span class="text-xs text-gray-500">{{ str_replace('_',' ',$measurement->verification_status) }}</span></div>
                    <p class="mt-1 text-sm text-gray-500">{{ $measurement->measurement_basis ?: 'Basis not recorded' }} · {{ $measurement->measured_on ?: 'Date not recorded' }} · {{ str_replace('_',' ',$measurement->source_type) }}</p>
                    @if($measurement->source_reference)<p class="mt-1 text-xs text-gray-500">Source: {{ $measurement->source_reference }}</p>@endif
                    @if($measurement->notes)<p class="mt-1 text-sm text-gray-600 dark:text-gray-300">{{ $measurement->notes }}</p>@endif
                </div>
            @empty
                <p class="text-sm text-gray-500">No current area measurements recorded.</p>
            @endforelse
        </div>
        @if($measurements->whereNotNull('superseded_at')->isNotEmpty())
            <details class="rounded-lg bg-gray-50 p-3 dark:bg-gray-800"><summary class="cursor-pointer text-sm font-semibold">Measurement history ({{ $measurements->whereNotNull('superseded_at')->count() }})</summary><div class="mt-3 space-y-2">@foreach($measurements->whereNotNull('superseded_at') as $measurement)<p class="text-sm text-gray-600 dark:text-gray-300">{{ str_replace('_',' ',$measurement->measurement_type) }} · {{ $measurement->area_value }} {{ $measurement->area_unit }} · superseded {{ \Illuminate\Support\Carbon::parse($measurement->superseded_at)->timezone('Asia/Kolkata')->format('d M Y, h:i A') }}</p>@endforeach</div></details>
        @endif
    </section>
    @if($canViewContacts)
        <section class="pfre-card space-y-5 p-5 sm:p-6">
            <div><h2 class="text-lg font-bold text-gray-900 dark:text-white">Ownership and contact relationships</h2><p class="mt-1 text-sm text-gray-500">Link owners, co-owners, landlords, tenants and other contacts. Active ownership percentages are validated against a 100% total.</p></div>
            @if($canManageOwnership && $contactOptions->isNotEmpty())
                <form data-property-ownership method="POST" action="{{ route('api.website.ownership.store',$property->id) }}" class="grid gap-3 rounded-xl bg-gray-50 p-4 dark:bg-gray-800 sm:grid-cols-2 lg:grid-cols-4">
                    @csrf
                    <div class="sm:col-span-2"><label class="pfre-form-label" for="ownership_contact_id">Contact *</label><select class="pfre-form-control" id="ownership_contact_id" name="contact_id" required><option value="">Select contact</option>@foreach($contactOptions as $contact)<option value="{{ $contact->id }}">{{ $contact->display_name }}{{ $contact->primary_phone ? ' · '.$contact->primary_phone : '' }}</option>@endforeach</select></div>
                    <div><label class="pfre-form-label" for="ownership_relationship_type">Relationship *</label><select class="pfre-form-control" id="ownership_relationship_type" name="relationship_type" required>@foreach(['owner'=>'Owner','co_owner'=>'Co-owner','landlord'=>'Landlord','tenant'=>'Tenant','buyer'=>'Buyer','seller'=>'Seller','authorized_signatory'=>'Authorized signatory','nominee'=>'Nominee','occupant'=>'Occupant','other'=>'Other'] as $key=>$label)<option value="{{ $key }}">{{ $label }}</option>@endforeach</select></div>
                    <div><label class="pfre-form-label" for="ownership_percentage">Ownership %</label><input class="pfre-form-control" id="ownership_percentage" name="ownership_percentage" type="number" min="0" max="100" step="0.0001"></div>
                    <div><label class="pfre-form-label" for="ownership_valid_from">Valid from</label><input class="pfre-form-control" id="ownership_valid_from" name="valid_from" type="date"></div>
                    <div><label class="pfre-form-label" for="ownership_valid_to">Valid to</label><input class="pfre-form-control" id="ownership_valid_to" name="valid_to" type="date"></div>
                    <div><label class="pfre-form-label" for="ownership_verification">Verification</label><select class="pfre-form-control" id="ownership_verification" name="verification_status">@foreach(['unverified'=>'Unverified','pending'=>'Pending','verified'=>'Verified','rejected'=>'Rejected'] as $key=>$label)<option value="{{ $key }}">{{ $label }}</option>@endforeach</select></div>
                    <div><label class="pfre-form-label" for="ownership_source_reference">Source reference</label><input class="pfre-form-control" id="ownership_source_reference" name="source_reference" maxlength="255"></div>
                    <div class="flex items-center gap-2 pt-6"><input id="ownership_is_primary" name="is_primary" type="checkbox" value="1"><label for="ownership_is_primary" class="text-sm">Primary contact</label></div>
                    <div class="sm:col-span-2 lg:col-span-3"><label class="pfre-form-label" for="ownership_notes">Notes</label><input class="pfre-form-control" id="ownership_notes" name="notes" maxlength="10000"></div>
                    <div class="flex items-end"><button class="pfre-btn-primary w-full" type="submit">Link Contact</button></div>
                </form>
            @elseif($canManageOwnership)
                <p class="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">No active contacts are available. Add a contact in Contacts 360° before linking ownership.</p>
            @endif
            <div class="space-y-3">
                @forelse($ownershipLinks as $link)
                    <div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                        <div class="min-w-0"><p class="font-semibold text-gray-900 dark:text-white">{{ $link->display_name ?: 'Contact record unavailable' }} @if($link->is_primary)<span class="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-800 dark:bg-blue-900 dark:text-blue-100">Primary</span>@endif</p><p class="text-sm text-gray-500">{{ str_replace('_',' ',$link->relationship_type) }}@if($link->ownership_percentage !== null) · {{ rtrim(rtrim(number_format((float)$link->ownership_percentage,4,'.',','),'0'),'.') }}%@endif · {{ str_replace('_',' ',$link->verification_status) }}</p><p class="text-xs text-gray-500">{{ $link->primary_phone ?: 'No phone recorded' }}{{ $link->email ? ' · '.$link->email : '' }} @if($link->contact_deleted_at) · Archived contact @endif</p>@if($link->valid_from || $link->valid_to)<p class="text-xs text-gray-500">Validity: {{ $link->valid_from ?: '—' }} to {{ $link->valid_to ?: 'Current' }}</p>@endif</div>
                        @if($canManageOwnership)<button type="button" class="pfre-btn-secondary min-h-9 text-xs" data-ownership-delete data-url="{{ url('/api/website/v1/property-contact-links/'.$link->id) }}">Archive link</button>@endif
                    </div>
                @empty
                    <p class="text-sm text-gray-500">No ownership or contact relationships recorded.</p>
                @endforelse
            </div>
        </section>
    @endif
    <section class="pfre-card p-5 sm:p-6">
        <h2 class="font-bold text-gray-900 dark:text-white">Property activity timeline</h2>
        <ol class="mt-4 space-y-4">
            @forelse ($timeline as $event)
                <li class="flex gap-3"><span class="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-primary-500"></span><div><p class="text-sm font-medium text-gray-800 dark:text-gray-200">{{ $event->title }}</p><p class="mt-1 text-xs text-gray-500">{{ str_replace('_',' ',$event->event_type) }} · {{ \Illuminate\Support\Carbon::parse($event->occurred_at)->timezone('Asia/Kolkata')->format('d M Y, h:i A') }}</p>@if($event->description)<p class="mt-1 text-sm text-gray-600 dark:text-gray-300">{{ $event->description }}</p>@endif</div></li>
            @empty <li class="text-sm text-gray-500">No property activity recorded yet.</li> @endforelse
        </ol>
    </section>
    <div class="flex flex-wrap gap-3"><a class="pfre-btn-secondary" href="{{ route('inventory.properties.index') }}">Back to Properties</a><form method="POST" action="{{ route('inventory.properties.archive',$property->id) }}" onsubmit="return confirm('Archive this property? Its record and history will be retained.')">@csrf @method('DELETE')<button class="pfre-btn-secondary" type="submit">Archive Property</button></form></div>
</div>
@push('scripts')
<script>
(() => {
    const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
    const sendJson = async (url, method, payload = null) => {
        const response = await fetch(url, {
            method,
            credentials: 'same-origin',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
                'X-CSRF-TOKEN': csrf
            },
            body: payload === null ? undefined : JSON.stringify(payload)
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
            const validation = result.errors ? Object.values(result.errors).flat().join('\n') : '';
            throw new Error(validation || result.message || result.error || 'The request could not be completed.');
        }
        return result;
    };
    document.querySelectorAll('[data-property-measurement], [data-property-ownership]').forEach((form) => {
        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const button = form.querySelector('button[type="submit"]');
            if (button) button.disabled = true;
            const payload = Object.fromEntries(new FormData(form).entries());
            if (form.querySelector('input[type="checkbox"][name="is_primary"]')) {
                payload.is_primary = form.querySelector('input[name="is_primary"]').checked;
            }
            if (form.querySelector('input[type="checkbox"][name="is_primary"]') && !payload.is_primary) delete payload.is_primary;
            try {
                await sendJson(form.action, 'POST', payload);
                window.location.reload();
            } catch (error) {
                window.alert(error.message);
                if (button) button.disabled = false;
            }
        });
    });
    document.querySelectorAll('[data-ownership-delete]').forEach((button) => {
        button.addEventListener('click', async () => {
            if (!window.confirm('Archive this ownership relationship? Its history will be retained.')) return;
            button.disabled = true;
            try {
                await sendJson(button.dataset.url, 'DELETE');
                window.location.reload();
            } catch (error) {
                window.alert(error.message);
                button.disabled = false;
            }
        });
    });
})();
</script>
@endpush

@endsection

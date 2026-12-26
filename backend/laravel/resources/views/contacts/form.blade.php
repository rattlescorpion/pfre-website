@extends('layouts.app')
@section('title', $contact ? 'Edit Contact' : 'Add Contact')
@section('content')
<div class="pfre-page mx-auto max-w-5xl space-y-6">
    <nav class="text-sm text-gray-500"><a href="{{ route('contacts.index') }}" class="hover:text-primary-600">Contacts 360°</a> / {{ $contact ? 'Edit contact' : 'Add contact' }}</nav>
    <x-page-header eyebrow="OMNI 360° · CONTACTS" :title="$contact ? 'Edit Contact' : 'Add Contact'" description="First, middle and last name fields accept multiple words. Missing tokens are added to the shared dictionary when saved." />
    @if ($errors->any()) <div role="alert" class="rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300"><ul class="list-inside list-disc">@foreach($errors->all() as $error)<li>{{ $error }}</li>@endforeach</ul></div> @endif
    @if (session('duplicate_candidates'))
        <section class="pfre-card border border-amber-300 p-5 dark:border-amber-700">
            <h2 class="font-bold text-amber-800 dark:text-amber-300">Possible duplicate contacts</h2>
            <p class="mt-1 text-sm text-gray-600 dark:text-gray-300">Review these matching phone or email records. No contact has been merged. Confirm only if this is a separate person.</p>
            <ul class="mt-3 divide-y divide-gray-100 dark:divide-gray-700">
                @foreach (session('duplicate_candidates') as $candidate)
                    <li class="py-2 text-sm"><strong>{{ $candidate['display_name'] }}</strong> · {{ $candidate['primary_phone'] ?: 'No phone' }} · {{ $candidate['email'] ?: 'No email' }}</li>
                @endforeach
            </ul>
            <form method="POST" action="{{ route('contacts.store') }}" class="mt-4">
                @csrf
                @foreach (old() as $key=>$value)
                    @if ($key !== '_token' && $key !== 'confirm_duplicate' && !is_array($value))
                        <input type="hidden" name="{{ $key }}" value="{{ $value }}">
                    @endif
                @endforeach
                <input type="hidden" name="confirm_duplicate" value="1">
                <button type="submit" class="pfre-btn-primary">Create separate contact anyway</button>
            </form>
        </section>
    @endif
    <form method="POST" action="{{ $contact ? route('contacts.update', $contact['id']) : route('contacts.store') }}" class="pfre-card space-y-7 p-5 sm:p-7">
        @csrf @if($contact) @method('PATCH') @endif
        <section class="space-y-4">
            <h2 class="pfre-section-title">Name details</h2>
            <div class="grid gap-4 sm:grid-cols-4">
                <div><label class="pfre-form-label" for="prefix">Prefix</label><select class="pfre-form-control" id="prefix" name="prefix"><option value="">—</option>@foreach(['Mr.','Mrs.','Ms.','Dr.','Adv.','Er.','Prof.'] as $v)<option value="{{ $v }}" @selected(old('prefix',$contact['prefix'] ?? '')===$v)>{{ $v }}</option>@endforeach</select></div>
                <div class="sm:col-span-3"><label class="pfre-form-label" for="first_name">First Name *</label><input class="pfre-form-control" id="first_name" name="first_name" list="name-dictionary" required maxlength="180" value="{{ old('first_name',$contact['first_name'] ?? '') }}"></div>
                <div class="sm:col-span-2"><label class="pfre-form-label" for="middle_name">Middle Name</label><input class="pfre-form-control" id="middle_name" name="middle_name" list="name-dictionary" maxlength="180" value="{{ old('middle_name',$contact['middle_name'] ?? '') }}"></div>
                <div class="sm:col-span-2"><label class="pfre-form-label" for="last_name">Last Name</label><input class="pfre-form-control" id="last_name" name="last_name" list="name-dictionary" maxlength="180" value="{{ old('last_name',$contact['last_name'] ?? '') }}"></div>
            </div>
            <datalist id="name-dictionary">@foreach($nameSuggestions as $suggestion)<option value="{{ $suggestion }}">@endforeach</datalist>
            <p class="text-xs text-gray-500">Dictionary suggestions are tenant-specific. You may enter compound names such as “Tasawwar Ali” or “Roy Chowdhury”; each word is stored as an ordered token. Exact spelling is preserved.</p>
        </section>
        <section class="space-y-4">
            <h2 class="pfre-section-title">Contact information</h2>
            <div class="grid gap-4 sm:grid-cols-2">
                <div><label class="pfre-form-label" for="nickname">Nickname</label><input class="pfre-form-control" id="nickname" name="nickname" value="{{ old('nickname',$contact['nickname'] ?? '') }}"></div>
                <div><label class="pfre-form-label" for="company">Company</label><input class="pfre-form-control" id="company" name="company" value="{{ old('company',$contact['company'] ?? '') }}"></div>
                <div><label class="pfre-form-label" for="primary_phone">Primary Phone</label><input class="pfre-form-control" id="primary_phone" name="primary_phone" type="tel" value="{{ old('primary_phone',$contact['primary_phone'] ?? '') }}"></div>
                <div><label class="pfre-form-label" for="wa_phone">WhatsApp Phone</label><input class="pfre-form-control" id="wa_phone" name="wa_phone" type="tel" value="{{ old('wa_phone',$contact['wa_phone'] ?? '') }}"></div>
                <div><label class="pfre-form-label" for="email">Email</label><input class="pfre-form-control" id="email" name="email" type="email" value="{{ old('email',$contact['email'] ?? '') }}"></div>
                <div><label class="pfre-form-label" for="contact_type">Contact Type</label><select class="pfre-form-control" id="contact_type" name="contact_type">@foreach(['Buyer','Seller','Tenant','Owner','Landlord','Builder','Channel Partner','Vendor','Other'] as $v)<option value="{{ $v }}" @selected(old('contact_type',$contact['contact_type'] ?? 'Buyer')===$v)>{{ $v }}</option>@endforeach</select></div>
                <div><label class="pfre-form-label" for="assigned_team_member_id">Assigned Team Member</label><select class="pfre-form-control" id="assigned_team_member_id" name="assigned_team_member_id"><option value="">Unassigned</option>@foreach($teamMembers as $member)<option value="{{ $member->id }}" @selected((string)old('assigned_team_member_id',$contact['assigned_team_member_id'] ?? '')===(string)$member->id)>{{ $member->full_name }}{{ $member->job_title ? ' · '.$member->job_title : '' }}</option>@endforeach</select></div>
                <div><label class="pfre-form-label" for="birthday">Birthday</label><input class="pfre-form-control" id="birthday" name="birthday" type="date" value="{{ old('birthday',$contact['birthday'] ?? '') }}"></div>
                <div><label class="pfre-form-label" for="anniversary">Anniversary</label><input class="pfre-form-control" id="anniversary" name="anniversary" type="date" value="{{ old('anniversary',$contact['anniversary'] ?? '') }}"></div>
            </div>
        </section>
        <section class="space-y-4">
            <h2 class="pfre-section-title">Address and lifecycle</h2>
            <div class="grid gap-4 sm:grid-cols-2">
                <div><label class="pfre-form-label" for="city">City</label><input class="pfre-form-control" id="city" name="city" value="{{ old('city',$contact['city'] ?? 'Mumbai') }}"></div>
                <div><label class="pfre-form-label" for="life_status">Life Status</label><select class="pfre-form-control" id="life_status" name="life_status">@foreach(['unknown'=>'Unknown','alive'=>'Alive','deceased'=>'Deceased'] as $k=>$v)<option value="{{ $k }}" @selected(old('life_status',$contact['life_status'] ?? 'unknown')===$k)>{{ $v }}</option>@endforeach</select></div>
                <div><label class="pfre-form-label" for="death_date">Date of Death (if applicable)</label><input class="pfre-form-control" id="death_date" name="death_date" type="date" value="{{ old('death_date',$contact['death_date'] ?? '') }}"></div>
                <div><label class="pfre-form-label" for="budget_range">Budget Range</label><input class="pfre-form-control" id="budget_range" name="budget_range" value="{{ old('budget_range',$contact['budget_range'] ?? '') }}"></div>
                <div class="sm:col-span-2"><label class="pfre-form-label" for="address">Address</label><textarea class="pfre-form-control" id="address" name="address" rows="2">{{ old('address',$contact['address'] ?? '') }}</textarea></div>
                <div class="sm:col-span-2"><label class="pfre-form-label" for="notes">Internal Notes</label><textarea class="pfre-form-control" id="notes" name="notes" rows="4">{{ old('notes',$contact['notes'] ?? '') }}</textarea></div>
                <div class="sm:col-span-2"><input type="hidden" name="vip_starred" value="0"><label class="inline-flex items-center gap-2 text-sm"><input type="checkbox" name="vip_starred" value="1" @checked(old('vip_starred',$contact['vip_starred'] ?? false))> Mark as VIP</label></div>
            </div>
        </section>
        <div class="flex flex-col-reverse gap-3 border-t border-gray-100 pt-5 dark:border-gray-700 sm:flex-row sm:justify-between">
            <a href="{{ $contact ? route('contacts.show',$contact['id']) : route('contacts.index') }}" class="pfre-btn-secondary text-center">Cancel</a>
            <button type="submit" class="pfre-btn-primary">{{ $contact ? 'Save Changes' : 'Create Contact' }}</button>
        </div>
    </form>
</div>
@endsection

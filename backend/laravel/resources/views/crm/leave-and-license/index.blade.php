@extends('layouts.app')
@section('title', 'Leave & Licence Workspace')
@section('page-title', 'CRM / Leave & Licence')
@section('content')
<div class="pfre-page space-y-6">
    <x-page-header eyebrow="CRM" title="Leave & Licence Workspace" description="Manage agreement records linked to Property 360 and Contact 360. Complete government registration on the official IGR portal." />
    <section class="pfre-card p-5 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
            <div><h2 class="text-base font-semibold text-gray-900 dark:text-white">Renewal &amp; expiry watchlist</h2><p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Agreements expiring in the next 60 days. Review and contact the parties early.</p></div>
            <span id="ll-expiry-count" class="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">Loading…</span>
        </div>
        <div id="ll-expiry-items" class="mt-4 space-y-2 text-sm"><p class="text-gray-500">Loading expiry records…</p></div>
    </section>

    <section class="pfre-card p-5 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
            <div><h2 class="text-base font-semibold text-gray-900 dark:text-white">Registration follow-up</h2><p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Agreements marked Submitted or Objection / Correction. Follow up on the official portal and update the record after each action.</p></div>
            <span id="ll-pending-count" class="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-900 dark:bg-sky-900/30 dark:text-sky-200">Loading…</span>
        </div>
        <div id="ll-pending-items" class="mt-4 space-y-2 text-sm"><p class="text-gray-500">Loading registration follow-ups…</p></div>
    </section>

    <section class="pfre-card p-5 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
                <h2 class="text-base font-semibold text-gray-900 dark:text-white">Agreement register</h2>
                <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Tenant-scoped records and workflow status.</p>
            </div>
            <a href="{{ route('crm.leave-and-license.sop') }}" class="text-sm font-semibold text-primary-700 hover:underline dark:text-primary-300">Open registration SOP</a>
        </div>
        <div id="ll-alert" class="mt-4 hidden rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200" role="alert"></div>
        <div class="mt-5 overflow-x-auto">
            <table class="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-700">
                <thead class="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                    <tr><th class="px-3 py-3">Property</th><th class="px-3 py-3">Agreement</th><th class="px-3 py-3">Term</th><th class="px-3 py-3">Monthly fee</th><th class="px-3 py-3">Status</th><th class="px-3 py-3">Police intimation</th><th class="px-3 py-3">Action</th></tr>
                </thead>
                <tbody id="ll-rows" class="divide-y divide-gray-100 dark:divide-gray-700">
                    <tr><td colspan="7" class="px-3 py-8 text-center text-gray-500">Loading agreements…</td></tr>
                </tbody>
            </table>
        </div>
        <div id="ll-empty" class="hidden py-8 text-center text-sm text-gray-500">No Leave & Licence records yet. Create the first record below.</div>
    </section>

    <section class="pfre-card p-5 sm:p-6">
        <h2 class="text-base font-semibold text-gray-900 dark:text-white">Create agreement record</h2>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Select an existing Property 360 record. The record starts in Draft; government submission is a separate manual step.</p>
        <form id="ll-create" class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 sm:col-span-2 lg:col-span-2">Property
                <select name="property_id" id="ll-property" required class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
                    <option value="">Loading properties…</option>
                </select>
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Property district (from parent Project 360)
                <input id="ll-district" type="text" readonly disabled placeholder="Select a property with Project 360 district" class="mt-1 block w-full rounded-lg border-gray-300 bg-gray-100 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300">
            </label>
            <div class="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200 sm:col-span-2 lg:col-span-3">
                <div class="font-semibold">IGR portal version: <span id="ll-portal-version">Select a district</span></div>
                <div id="ll-portal-description" class="mt-1">2.0 is currently scoped to Mumbai City, Mumbai Suburban and Pune District. Other Maharashtra districts use version 1.9, as per the current PFRE operating rule.</div>
                <div class="mt-2 flex flex-wrap gap-4"><a href="https://leaveandlicense.igrmaharashtra.gov.in/" target="_blank" rel="noopener noreferrer" class="font-semibold underline">Open 2.0 portal</a><a href="https://efilingigr.maharashtra.gov.in/ereg/" target="_blank" rel="noopener noreferrer" class="font-semibold underline">Open 1.9 portal</a></div>
            </div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Village (from Project 360)
                <input id="ll-village" type="text" readonly disabled class="mt-1 block w-full rounded-lg border-gray-300 bg-gray-100 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Taluka (from Project 360)
                <input id="ll-taluka" type="text" readonly disabled class="mt-1 block w-full rounded-lg border-gray-300 bg-gray-100 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Police station
                <input name="police_station_name" maxlength="160" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Agreement type
                <select name="agreement_type" required class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
                    <option value="standard">Standard residential</option><option value="heavy_deposit">Heavy deposit</option><option value="commercial">Commercial</option><option value="other">Other</option>
                </select>
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Commencement date
                <input name="commencement_date" type="date" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Expiry date
                <input name="expiry_date" type="date" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Monthly licence fee (₹)
                <input name="monthly_license_fee" type="number" min="0" step="0.01" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Refundable security deposit (₹)
                <input name="security_deposit" type="number" min="0" step="0.01" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Premises use
                <select name="premises_use" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"><option value="residential">Residential</option><option value="non_residential">Non-residential</option><option value="mixed">Mixed use</option><option value="other">Other</option></select>
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Refundable deposit (₹)
                <input name="refundable_deposit_amount" type="number" min="0" step="0.01" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Non-refundable deposit (₹)
                <input name="non_refundable_deposit_amount" type="number" min="0" step="0.01" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Escalation type
                <select name="escalation_type" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"><option value="none">No escalation recorded</option><option value="percentage">Percentage increase</option><option value="fixed_amount">Fixed amount increase</option></select>
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Escalation value (% or ₹)
                <input name="escalation_value" type="number" min="0" step="0.01" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Escalation interval (months)
                <input name="escalation_interval_months" type="number" min="1" max="600" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Maintenance responsibility
                <select name="maintenance_responsibility" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"><option value="as_agreed">As agreed</option><option value="licensee">Licensee</option><option value="licensor">Licensor</option><option value="shared">Shared</option></select>
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Maintenance amount (₹)
                <input name="maintenance_amount" type="number" min="0" step="0.01" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Utilities responsibility
                <select name="utilities_responsibility" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"><option value="as_agreed">As agreed</option><option value="licensee">Licensee</option><option value="licensor">Licensor</option><option value="shared">Shared</option></select>
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Repairs responsibility
                <select name="repairs_responsibility" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"><option value="as_agreed">As agreed</option><option value="licensee">Licensee</option><option value="licensor">Licensor</option><option value="shared">Shared</option></select>
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 sm:col-span-2 lg:col-span-3">Permitted use / restrictions
                <textarea name="permitted_use" rows="2" maxlength="2000" placeholder="State the agreed permitted use and restrictions; do not assume legal terms." class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"></textarea>
            </label>
            <fieldset class="sm:col-span-2 lg:col-span-3 grid grid-cols-1 gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700 sm:grid-cols-3">
                <legend class="px-1 text-sm font-semibold">Other charge allocation</legend>
                <label class="text-sm">Society / building charges<select name="charge_allocation[society_charges]" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><option value="as_agreed">As agreed</option><option value="licensee">Licensee</option><option value="licensor">Licensor</option><option value="shared">Shared</option><option value="not_applicable">Not applicable</option></select></label>
                <label class="text-sm">Property tax<select name="charge_allocation[property_tax]" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><option value="as_agreed">As agreed</option><option value="licensee">Licensee</option><option value="licensor">Licensor</option><option value="shared">Shared</option><option value="not_applicable">Not applicable</option></select></label>
                <label class="text-sm">Electricity / water / gas<select name="charge_allocation[utilities]" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><option value="as_agreed">As agreed</option><option value="licensee">Licensee</option><option value="licensor">Licensor</option><option value="shared">Shared</option><option value="not_applicable">Not applicable</option></select></label>
            </fieldset>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Lock-in (months)
                <input name="lock_in_months" type="number" min="0" max="600" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">Notice period (days)
                <input name="notice_period_days" type="number" min="0" max="3650" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white">
            </label>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 sm:col-span-2 lg:col-span-3">Internal notes
                <textarea name="internal_notes" rows="2" maxlength="5000" class="mt-1 block w-full rounded-lg border-gray-300 bg-white text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-white"></textarea>
            </label>
            <div class="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-3">
                <button type="submit" id="ll-submit" disabled class="inline-flex items-center rounded-lg bg-primary-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-800 disabled:opacity-50">Create Draft Record</button>
                <span class="text-xs text-gray-500">PAN, Aadhaar OTPs and biometric data are not collected in this workspace.</span>
            </div>
        </form>
    </section>

    <section id="ll-detail" class="pfre-card hidden p-5 sm:p-6" aria-live="polite"></section>

    <section class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
        <strong>Registration boundary:</strong> PFRE tracks the agreement and supporting milestones. Payment on the IGR portal, Aadhaar authentication, biometrics, signing, Sub-Registrar processing and certificate issuance remain government-portal actions. Agreement documents use private, organisation-scoped storage routes; Production uploads remain disabled until durable S3-compatible storage is configured.
    </section>
</div>
<script>
(() => {
    const api = '/api/website/v1';
    const rows = document.getElementById('ll-rows');
    const alertBox = document.getElementById('ll-alert');
    const propertySelect = document.getElementById('ll-property');
    const propertyRecords = new Map();
    const empty = document.getElementById('ll-empty');
    const detail = document.getElementById('ll-detail');
    const form = document.getElementById('ll-create');
    const submit = document.getElementById('ll-submit');
    const districtSelect = document.getElementById('ll-district');
    const portalVersion = document.getElementById('ll-portal-version');
    const portalDescription = document.getElementById('ll-portal-description');
    const version20Districts = new Set(['mumbai city', 'mumbai suburban', 'pune', 'pune district']);
    function updatePortalRoute() {
        const district = districtSelect.value.trim();
        if (!district) { portalVersion.textContent = 'Select a property with Project 360 district'; return; }
        const version = version20Districts.has(district.toLowerCase()) ? '2.0' : '1.9';
        portalVersion.textContent = version;
        portalDescription.textContent = version === '2.0'
            ? district + ' is currently routed to eRegistration Leave & Licence 2.0.'
            : district + ' is currently routed to eRegistration Leave & Licence 1.9.';
    }
    districtSelect.addEventListener('change', updatePortalRoute);
    const esc = (value) => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
    const money = (value) => value == null ? '—' : '₹' + Number(value).toLocaleString('en-IN');
    async function request(path, options = {}) {
        const isFormData = options.body instanceof FormData;
        const headers = {'Accept':'application/json', ...(isFormData ? {} : {'Content-Type':'application/json'}), ...(options.headers || {})};
        const response = await fetch(api + path, { credentials: 'same-origin', ...options, headers });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload.success === false) throw new Error(payload.message || payload.error || 'Request failed. Check your access and try again.');
        return payload.data ?? payload;
    }
    function showError(message) {
        alertBox.textContent = message;
        alertBox.classList.remove('hidden');
    }
    function collectFormData(targetForm) {
        const data = {};
        const charges = {};
        for (const [key, value] of new FormData(targetForm).entries()) {
            const match = key.match(/^charge_allocation\[([^\]]+)\]$/);
            if (match) charges[match[1]] = value;
            else if (key === 'charge_allocation' && value.trim() !== '') {
                try { data.charge_allocation = JSON.parse(value); }
                catch (_) { throw new Error('Charge allocation must be valid JSON.'); }
            } else data[key] = value;
        }
        if (Object.keys(charges).length) data.charge_allocation = charges;
        return data;
    }
    function applyPropertyLocation() {
        const property = propertyRecords.get(String(propertySelect.value));
        const hasProjectLocation = Boolean(property && property.project_id && property.district);
        districtSelect.value = hasProjectLocation ? property.district : '';
        districtSelect.disabled = true;
        districtSelect.title = 'Inherited from the parent Project 360 record. Update Project 360 to change the location.';
        document.getElementById('ll-village').value = hasProjectLocation ? (property.village || '') : '';
        document.getElementById('ll-taluka').value = hasProjectLocation ? (property.taluka || '') : '';
        submit.disabled = !hasProjectLocation;
        if (!hasProjectLocation) {
            portalDescription.textContent = 'Select a Property 360 record linked to a Project 360 record with a district. Update the parent Project 360 location before creating this agreement.';
        }
        updatePortalRoute();
    }
    propertySelect.addEventListener('change', applyPropertyLocation);
    async function loadProperties() {
        const data = await request('/crm/leave-and-license/properties');
        const items = Array.isArray(data) ? data : (data.data || []);
        propertyRecords.clear();
        items.forEach(p => propertyRecords.set(String(p.id), p));
        propertySelect.innerHTML = '<option value="">Select a Property 360 record</option>' + items.map(p => '<option value="' + esc(p.id) + '">' + esc(p.title || p.id) + (p.locality ? ' — ' + esc(p.locality) : '') + (p.district ? ' · ' + esc(p.district) : '') + '</option>').join('');
        if (!items.length) propertySelect.innerHTML = '<option value="">No properties available in this organisation</option>';
        applyPropertyLocation();
    }
    async function loadReminders() {
        const data = await request('/crm/leave-and-license/reminders?days=60');
        const items = Array.isArray(data) ? data : (data.data || []);
        document.getElementById('ll-expiry-count').textContent = items.length + ' upcoming';
        const target = document.getElementById('ll-expiry-items');
        target.innerHTML = items.length ? items.map(a => '<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-100 p-3 dark:border-gray-700"><div><div class="font-semibold text-gray-900 dark:text-white">' + esc(a.property_title || 'Property') + '</div><div class="text-xs text-gray-500">' + esc(a.agreement_ref || a.id.slice(0,8)) + ' · ' + esc(a.expiry_date) + '</div></div><div class="text-right"><div class="font-semibold">' + esc(a.days_remaining) + ' days left</div><button type="button" data-open="' + esc(a.id) + '" class="text-xs font-semibold text-primary-700 hover:underline dark:text-primary-300">Open agreement</button></div></div>').join('') : '<p class="rounded-lg bg-gray-50 p-4 text-gray-500 dark:bg-gray-800">No agreements are due to expire in the next 60 days.</p>';
    }
    async function loadPendingRegistration() {
        const data = await request('/crm/leave-and-license/pending-registration');
        const items = Array.isArray(data) ? data : (data.data || []);
        document.getElementById('ll-pending-count').textContent = items.length + ' pending';
        const target = document.getElementById('ll-pending-items');
        target.innerHTML = items.length ? items.map(a => '<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-100 p-3 dark:border-gray-700"><div><div class="font-semibold text-gray-900 dark:text-white">' + esc(a.property_title || 'Property') + '</div><div class="text-xs text-gray-500">' + esc(a.agreement_ref || a.id.slice(0,8)) + ' · ' + esc(a.status.replaceAll('_',' ')) + (a.government_registration_number ? ' · IGR: ' + esc(a.government_registration_number) : '') + '</div></div><div class="text-right"><div class="font-semibold">' + esc(a.days_pending) + ' days pending</div><button type="button" data-open="' + esc(a.id) + '" class="text-xs font-semibold text-primary-700 hover:underline dark:text-primary-300">Open agreement</button></div></div>').join('') : '<p class="rounded-lg bg-gray-50 p-4 text-gray-500 dark:bg-gray-800">No agreements are awaiting registration follow-up.</p>';
    }
    async function loadAgreements() {
        const data = await request('/crm/leave-and-license?limit=100');
        const items = Array.isArray(data) ? data : (data.data || []);
        rows.innerHTML = items.map(a => '<tr><td class="px-3 py-3"><div class="font-semibold text-gray-900 dark:text-white">' + esc(a.property_title || 'Property') + '</div><div class="text-xs text-gray-500">' + esc(a.property_locality || '') + '</div></td><td class="px-3 py-3">' + esc(a.agreement_ref || a.id.slice(0,8)) + '<div class="text-xs text-gray-500">' + esc(a.agreement_type) + '</div></td><td class="px-3 py-3">' + esc(a.commencement_date || '—') + ' → ' + esc(a.expiry_date || '—') + '</td><td class="px-3 py-3">' + money(a.monthly_license_fee) + '</td><td class="px-3 py-3"><span class="rounded-full bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700 dark:bg-gray-700 dark:text-gray-200">' + esc(a.status.replaceAll('_',' ')) + '</span></td><td class="px-3 py-3">' + esc(a.police_intimation_status.replaceAll('_',' ')) + '</td><td class="px-3 py-3"><button type="button" data-open="' + esc(a.id) + '" class="font-semibold text-primary-700 hover:underline dark:text-primary-300">Details</button></td></tr>').join('');
        empty.classList.toggle('hidden', items.length > 0);
        if (!items.length) rows.innerHTML = '';
    }
    async function openDetail(id) {
        const result = await request('/crm/leave-and-license/' + encodeURIComponent(id));
        const a = result.agreement;
        detail.innerHTML = '<div class="flex flex-wrap items-start justify-between gap-3"><div><h2 class="text-base font-semibold text-gray-900 dark:text-white">Agreement ' + esc(a.agreement_ref || a.id.slice(0,8)) + '</h2><p class="mt-1 text-sm text-gray-500">Status: ' + esc(a.status.replaceAll('_',' ')) + '</p><p class="mt-1 text-xs text-gray-500">District: ' + esc(a.property_district || 'Not set') + ' · IGR ' + esc(a.igr_portal_version || 'Not assigned') + '</p><a class="mt-1 inline-block text-xs font-semibold text-primary-700 underline" target="_blank" rel="noopener noreferrer" href="' + (a.igr_portal_version === '2.0' ? 'https://leaveandlicense.igrmaharashtra.gov.in/' : 'https://efilingigr.maharashtra.gov.in/ereg/') + '">Open assigned IGR portal</a></div><button type="button" id="ll-close-detail" class="text-sm text-gray-500 hover:underline">Close</button></div><div class="mt-4 grid gap-4 sm:grid-cols-2"><div><h3 class="text-sm font-semibold">Parties</h3><ul class="mt-2 space-y-2 text-sm">' + (result.parties || []).map(p => '<li>' + esc(p.display_name) + ' — ' + esc(p.party_role) + '</li>').join('') + '</ul></div><div><h3 class="text-sm font-semibold">Activity</h3><ul class="mt-2 space-y-2 text-sm">' + (result.events || []).map(e => '<li><span class="font-medium">' + esc(e.event_type.replaceAll('_',' ')) + '</span><span class="text-gray-500"> · ' + esc(e.created_at) + '</span></li>').join('') + '</ul></div></div><form id="ll-agreement-terms" class="mt-5 grid gap-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700 sm:grid-cols-2 lg:grid-cols-3"><div class="sm:col-span-2 lg:col-span-3"><h3 class="text-sm font-semibold">Agreement particulars</h3><p class="mt-1 text-xs text-gray-500">Edit structured commercial terms. Responsibility fields accept licensee, licensor, shared or as_agreed.</p></div><label class="text-xs font-medium">Premises use<input name="premises_use" value="' + esc(a.premises_use || 'residential') + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Refundable deposit (₹)<input name="refundable_deposit_amount" type="number" min="0" step="0.01" value="' + esc(a.refundable_deposit_amount) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Non-refundable deposit (₹)<input name="non_refundable_deposit_amount" type="number" min="0" step="0.01" value="' + esc(a.non_refundable_deposit_amount) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Escalation type<input name="escalation_type" value="' + esc(a.escalation_type || 'none') + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Escalation value<input name="escalation_value" type="number" min="0" step="0.01" value="' + esc(a.escalation_value) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Escalation interval (months)<input name="escalation_interval_months" type="number" min="1" max="600" value="' + esc(a.escalation_interval_months) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Maintenance responsibility<input name="maintenance_responsibility" value="' + esc(a.maintenance_responsibility || 'as_agreed') + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Maintenance amount (₹)<input name="maintenance_amount" type="number" min="0" step="0.01" value="' + esc(a.maintenance_amount) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Utilities responsibility<input name="utilities_responsibility" value="' + esc(a.utilities_responsibility || 'as_agreed') + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Repairs responsibility<input name="repairs_responsibility" value="' + esc(a.repairs_responsibility || 'as_agreed') + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium sm:col-span-2 lg:col-span-3">Permitted use / restrictions<textarea name="permitted_use" rows="2" maxlength="2000" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900">' + esc(a.permitted_use || '') + '</textarea></label><label class="text-xs font-medium sm:col-span-2 lg:col-span-3">Charge allocation JSON<textarea name="charge_allocation" rows="2" class="mt-1 block w-full rounded-lg border-gray-300 text-sm font-mono dark:border-gray-600 dark:bg-gray-900">' + esc(typeof a.charge_allocation === 'string' ? a.charge_allocation : JSON.stringify(a.charge_allocation || {})) + '</textarea></label><button type="submit" class="rounded-lg bg-primary-700 px-3 py-2 text-sm font-semibold text-white">Save agreement particulars</button></form><form id="ll-add-party" class="mt-5 grid gap-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700 sm:grid-cols-2 lg:grid-cols-4"><div class="sm:col-span-2 lg:col-span-4"><h3 class="text-sm font-semibold">Add agreement party</h3><p class="mt-1 text-xs text-gray-500">Use an existing Contact 360 ID when available; the server validates organisation ownership.</p></div><input name="display_name" required maxlength="255" placeholder="Party full name / legal name" class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><select name="party_role" class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><option value="licensor">Licensor</option><option value="licensee">Licensee</option><option value="witness">Witness</option><option value="broker">Broker</option><option value="authorized_signatory">Authorised signatory</option></select><select name="party_kind" class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><option value="individual">Individual</option><option value="company">Company</option><option value="partnership">Partnership</option><option value="other">Other</option></select><input name="contact_id" placeholder="Optional Contact 360 ID" class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><input name="phone" placeholder="Mobile" class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><input name="email" type="email" placeholder="Email" class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><button type="submit" class="rounded-lg bg-primary-700 px-3 py-2 text-sm font-semibold text-white">Add party</button></form><div class="mt-4 flex flex-wrap gap-2"><select id="ll-status" class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900">' + ['draft','data_ready','draft_reviewed','awaiting_payment','payment_confirmed','awaiting_execution','executed','submitted','objection_correction','successfully_registered','closed','cancelled'].map(s => '<option value="' + s + '"' + (s === a.status ? ' selected' : '') + '>' + s.replaceAll('_',' ') + '</option>').join('') + '</select><button type="button" id="ll-save-status" data-id="' + esc(a.id) + '" class="rounded-lg bg-primary-700 px-3 py-2 text-sm font-semibold text-white">Update status</button></div><form id="ll-registration-details" class="mt-5 grid gap-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700 sm:grid-cols-2 lg:grid-cols-3"><div class="sm:col-span-2 lg:col-span-3"><h3 class="text-sm font-semibold">Government registration &amp; police intimation</h3><p class="mt-1 text-xs text-gray-500">Capture the details printed on the government receipt and police tenant-information output. Do not enter Aadhaar numbers, OTPs or biometric data.</p></div><label class="text-xs font-medium">Property district (from Project 360)<input type="text" readonly disabled value="' + esc(a.property_district) + '" class="mt-1 block w-full rounded-lg border-gray-300 bg-gray-100 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"></label><div class="text-xs font-semibold">Assigned portal: IGR ' + esc(a.igr_portal_version || 'will be assigned from district') + '</div><label class="text-xs font-medium">IGR Registration Number<input name="government_registration_number" maxlength="120" value="' + esc(a.government_registration_number) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Sub-Registrar Office<input name="sub_registrar_office" maxlength="255" value="' + esc(a.sub_registrar_office) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">IGR Payment Reference<input name="government_payment_reference" maxlength="120" value="' + esc(a.government_payment_reference) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Portal Submission Date<input name="government_portal_submitted_at" type="date" value="' + esc(a.government_portal_submitted_at ? String(a.government_portal_submitted_at).slice(0,10) : '') + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Registration Date<input name="government_registered_at" type="date" value="' + esc(a.government_registered_at ? String(a.government_registered_at).slice(0,10) : '') + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Police Intimation Status<select name="police_intimation_status" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900">' + ['not_started','pending','submitted','acknowledged','not_required'].map(s => '<option value="' + s + '"' + (s === a.police_intimation_status ? ' selected' : '') + '>' + s.replaceAll('_',' ') + '</option>').join('') + '</select></label><label class="text-xs font-medium">Police Intimation Reference<input name="police_intimation_reference" maxlength="120" value="' + esc(a.police_intimation_reference) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Police Intimation Date<input name="police_intimation_submitted_at" type="date" value="' + esc(a.police_intimation_submitted_at ? String(a.police_intimation_submitted_at).slice(0,10) : '') + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Receipt number<input name="registration_receipt_number" maxlength="120" value="' + esc(a.registration_receipt_number) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Receipt date<input name="registration_receipt_date" type="date" value="' + esc(a.registration_receipt_date ? String(a.registration_receipt_date).slice(0,10) : '') + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Document number<input name="registration_document_number" maxlength="120" value="' + esc(a.registration_document_number) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Article type<input name="registration_article_type" maxlength="160" value="' + esc(a.registration_article_type || '36-A - Leave and Licenses') + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Document handling charges (₹)<input name="document_handling_charges" type="number" min="0" step="0.01" value="' + esc(a.document_handling_charges) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Government GRN / PRN<input name="government_grn_prn" maxlength="120" value="' + esc(a.government_grn_prn) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Village (from Project 360)<input type="text" readonly disabled value="' + esc(a.village_name) + '" class="mt-1 block w-full rounded-lg border-gray-300 bg-gray-100 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"></label><label class="text-xs font-medium">Taluka (from Project 360)<input type="text" readonly disabled value="' + esc(a.taluka_name) + '" class="mt-1 block w-full rounded-lg border-gray-300 bg-gray-100 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"></label><label class="text-xs font-medium">Police station<input name="police_station_name" maxlength="160" value="' + esc(a.police_station_name) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Police report reference<input name="police_report_reference" maxlength="120" value="' + esc(a.police_report_reference) + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">Police report generated at<input name="police_report_generated_at" type="datetime-local" value="' + esc(a.police_report_generated_at ? String(a.police_report_generated_at).slice(0,16) : '') + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><label class="text-xs font-medium">CCTNS expected availability date<input name="cctns_available_on" type="date" value="' + esc(a.cctns_available_on ? String(a.cctns_available_on).slice(0,10) : '') + '" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><button type="submit" class="self-end rounded-lg bg-primary-700 px-3 py-2 text-sm font-semibold text-white">Save registration details</button></form><section class="mt-5 rounded-lg border border-gray-200 p-4 dark:border-gray-700"><h3 class="text-sm font-semibold">Payment milestones</h3><ul class="mt-3 space-y-2 text-sm">' + (result.payments || []).map(p => '<li class="grid gap-2 rounded-md border border-gray-100 p-3 dark:border-gray-700 sm:grid-cols-[1fr_auto]"><div><div class="font-medium">' + esc(p.payment_category.replaceAll('_',' ')) + ' · ' + money(p.amount) + '</div><div class="text-xs text-gray-500">' + esc(p.payment_status) + (p.payment_reference ? ' · Ref: ' + esc(p.payment_reference) : '') + '</div></div><div class="flex flex-wrap items-center gap-2"><select data-payment-status="' + esc(p.id) + '" class="rounded-lg border-gray-300 text-xs dark:border-gray-600 dark:bg-gray-900">' + ['pending','paid','failed','refunded'].map(s => '<option value="' + s + '"' + (s === p.payment_status ? ' selected' : '') + '>' + s + '</option>').join('') + '</select><input data-payment-date="' + esc(p.id) + '" type="date" value="' + esc(p.paid_at ? String(p.paid_at).slice(0,10) : '') + '" aria-label="Payment date" class="rounded-lg border-gray-300 text-xs dark:border-gray-600 dark:bg-gray-900"><button type="button" data-save-payment="' + esc(p.id) + '" class="rounded-lg border border-gray-300 px-2 py-1 text-xs font-semibold dark:border-gray-600">Save</button></div></li>').join('') + '</ul><form id="ll-add-payment" class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><select name="payment_category" required class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><option value="stamp_duty">Stamp duty</option><option value="registration_fee">Registration fee</option><option value="police_verification">Police verification</option><option value="service_charge">Service charge</option><option value="other">Other</option></select><input name="amount" type="number" min="0.01" step="0.01" required placeholder="Amount (₹)" class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><select name="payment_status" required class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><option value="pending">Pending</option><option value="paid">Paid</option><option value="failed">Failed</option><option value="refunded">Refunded</option></select><select name="payment_method" class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><option value="">Payment method</option><option value="online">Online</option><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="card">Card</option><option value="cheque">Cheque</option><option value="other">Other</option></select><input name="payment_reference" maxlength="120" placeholder="Transaction / receipt reference" class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><label class="text-xs font-medium">Paid date (required for Paid)<input name="paid_at" type="date" class="mt-1 block w-full rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"></label><input name="notes" maxlength="2000" placeholder="Notes" class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><button type="submit" class="rounded-lg bg-primary-700 px-3 py-2 text-sm font-semibold text-white">Record payment</button></form></section><section class="mt-5 rounded-lg border border-gray-200 p-4 dark:border-gray-700"><h3 class="text-sm font-semibold">Private agreement documents</h3><p class="mt-1 text-xs text-gray-500">PDF, JPEG or PNG · Maximum 15 MB. Access is organisation-scoped; no public file URLs are generated. Production uploads stay disabled until durable private S3-compatible storage is configured.</p><ul class="mt-3 space-y-2 text-sm">' + (result.documents || []).map(doc => '<li class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-gray-100 p-3 dark:border-gray-700"><div><div class="font-medium">' + esc(doc.original_filename) + '</div><div class="text-xs text-gray-500">' + esc(doc.document_type.replaceAll('_',' ')) + ' · ' + esc(doc.byte_size) + ' bytes</div></div><div class="flex gap-2"><a href="' + api + '/crm/leave-and-license/' + encodeURIComponent(a.id) + '/documents/' + encodeURIComponent(doc.id) + '" class="rounded-lg border border-gray-300 px-2 py-1 text-xs font-semibold dark:border-gray-600">Download</a><button type="button" data-archive-document="' + esc(doc.id) + '" class="rounded-lg border border-gray-300 px-2 py-1 text-xs font-semibold text-red-700 dark:border-gray-600">Archive</button></div></li>').join('') + '</ul><form id="ll-upload-document" class="mt-4 grid gap-3 sm:grid-cols-3" enctype="multipart/form-data"><select name="document_type" required class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><option value="draft_agreement">Draft agreement</option><option value="executed_agreement">Executed agreement</option><option value="registration_receipt">Registration receipt</option><option value="index_ii">Index II</option><option value="payment_receipt">Payment receipt</option><option value="police_intimation">Police intimation</option><option value="identity_supporting">Identity supporting document</option><option value="other">Other</option></select><input name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" class="rounded-lg border-gray-300 text-sm dark:border-gray-600 dark:bg-gray-900"><button type="submit" class="rounded-lg bg-primary-700 px-3 py-2 text-sm font-semibold text-white">Upload private document</button></form></section>';
        detail.classList.remove('hidden');
        detail.scrollIntoView({behavior:'smooth', block:'start'});
        document.getElementById('ll-close-detail').addEventListener('click', () => detail.classList.add('hidden'));
        document.getElementById('ll-upload-document').addEventListener('submit', async (event) => {
            event.preventDefault();
            const uploadForm = event.currentTarget;
            const formData = new FormData(uploadForm);
            try {
                await request('/crm/leave-and-license/' + encodeURIComponent(a.id) + '/documents', {method:'POST', body:formData});
                await openDetail(a.id);
                await loadAgreements();
            } catch (error) { showError(error.message); }
        });
        detail.querySelectorAll('[data-archive-document]').forEach(button => {
            button.addEventListener('click', async () => {
                if (!confirm('Archive this document? It will no longer be downloadable, but the stored file will be retained for controlled retention review.')) return;
                try {
                    await request('/crm/leave-and-license/' + encodeURIComponent(a.id) + '/documents/' + encodeURIComponent(button.dataset.archiveDocument), {method:'DELETE'});
                    await openDetail(a.id);
                } catch (error) { showError(error.message); }
            });
        });
        document.getElementById('ll-add-party').addEventListener('submit', async (event) => {
            event.preventDefault();
            const partyForm = event.currentTarget;
            const partyData = Object.fromEntries(new FormData(partyForm).entries());
            if (partyData.contact_id === '') delete partyData.contact_id;
            try {
                await request('/crm/leave-and-license/' + encodeURIComponent(a.id) + '/parties', {method:'POST', body:JSON.stringify(partyData)});
                await openDetail(a.id);
                await loadAgreements();
            } catch (error) { showError(error.message); }
        });
        document.getElementById('ll-add-payment').addEventListener('submit', async (event) => {
            event.preventDefault();
            const paymentForm = event.currentTarget;
            const paymentData = Object.fromEntries(new FormData(paymentForm).entries());
            for (const key of Object.keys(paymentData)) if (paymentData[key] === '') delete paymentData[key];
            try {
                await request('/crm/leave-and-license/' + encodeURIComponent(a.id) + '/payments', {method:'POST', body:JSON.stringify(paymentData)});
                await openDetail(a.id);
                await loadAgreements();
            } catch (error) { showError(error.message); }
        });
        detail.querySelectorAll('[data-save-payment]').forEach(button => {
            button.addEventListener('click', async () => {
                const paymentId = button.dataset.savePayment;
                const status = detail.querySelector('[data-payment-status="' + paymentId + '"]').value;
                const paidAt = detail.querySelector('[data-payment-date="' + paymentId + '"]').value;
                const payload = {payment_status:status};
                if (paidAt) payload.paid_at = paidAt;
                try {
                    await request('/crm/leave-and-license/' + encodeURIComponent(a.id) + '/payments/' + encodeURIComponent(paymentId), {method:'PATCH', body:JSON.stringify(payload)});
                    await openDetail(a.id);
                    await loadAgreements();
                } catch (error) { showError(error.message); }
            });
        });
        document.getElementById('ll-registration-details').addEventListener('submit', async (event) => {
            event.preventDefault();
            const detailsForm = event.currentTarget;
            const detailsData = Object.fromEntries(new FormData(detailsForm).entries());
            for (const key of Object.keys(detailsData)) if (detailsData[key] === '') detailsData[key] = null;
            try {
                await request('/crm/leave-and-license/' + encodeURIComponent(a.id), {method:'PATCH', body:JSON.stringify(detailsData)});
                await loadAgreements();
                await openDetail(a.id);
            } catch (error) { showError(error.message); }
        });
        document.getElementById('ll-agreement-terms').addEventListener('submit', async (event) => {
            event.preventDefault();
            const termsForm = event.currentTarget;
            let termsData;
            try { termsData = collectFormData(termsForm); }
            catch (error) { showError(error.message); return; }
            for (const key of ['refundable_deposit_amount','non_refundable_deposit_amount','escalation_value','escalation_interval_months','maintenance_amount']) if (termsData[key] === '') termsData[key] = null;
            if (termsData.permitted_use === '') termsData.permitted_use = null;
            try {
                await request('/crm/leave-and-license/' + encodeURIComponent(a.id), {method:'PATCH', body:JSON.stringify(termsData)});
                await loadAgreements();
                await openDetail(a.id);
            } catch (error) { showError(error.message); }
        });
        document.getElementById('ll-save-status').addEventListener('click', async (event) => {
            const button = event.currentTarget;
            button.disabled = true;
            try {
                await request('/crm/leave-and-license/' + button.dataset.id, {method:'PATCH', body:JSON.stringify({status:document.getElementById('ll-status').value})});
                await loadAgreements();
                await openDetail(button.dataset.id);
            } catch (error) { showError(error.message); }
            finally { button.disabled = false; }
        });
    }
    rows.addEventListener('click', (event) => {
        const button = event.target.closest('[data-open]');
        if (button) openDetail(button.dataset.open).catch(error => showError(error.message));
    });
    document.getElementById('ll-pending-items').addEventListener('click', (event) => {
        const button = event.target.closest('[data-open]');
        if (button) openDetail(button.dataset.open).catch(error => showError(error.message));
    });
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        alertBox.classList.add('hidden');
        submit.disabled = true;
        const data = collectFormData(form);
        for (const key of ['monthly_license_fee','security_deposit','lock_in_months','notice_period_days','refundable_deposit_amount','non_refundable_deposit_amount','escalation_value','escalation_interval_months','maintenance_amount']) if (data[key] === '') delete data[key];
        for (const key of ['commencement_date','expiry_date','internal_notes']) if (data[key] === '') delete data[key];
        try {
            await request('/crm/leave-and-license', {method:'POST', body:JSON.stringify(data)});
            form.reset();
            applyPropertyLocation();
            await loadAgreements();
        } catch (error) { showError(error.message); }
        finally { submit.disabled = false; }
    });
    Promise.all([loadProperties(), loadAgreements(), loadReminders(), loadPendingRegistration()]).catch(error => showError(error.message));
})();
</script>
@endsection

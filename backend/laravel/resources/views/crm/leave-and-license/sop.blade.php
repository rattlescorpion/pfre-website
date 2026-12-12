@extends('layouts.app')
@section('title', 'Leave and Licence Registration')
@section('page-title', 'CRM / Leave and Licence')
@section('content')
<div class="pfre-page space-y-6">
    <x-page-header eyebrow="CRM / PROPERTY OPERATIONS" title="Leave and Licence Registration" description="PFRE operating guide for Maharashtra IGR Leave and License 2.0." />

    <section class="pfre-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div class="min-w-0">
            <p class="text-sm font-semibold text-gray-900 dark:text-white">Government registration portal</p>
            <p class="mt-1 text-sm text-gray-600 dark:text-gray-300">Prepare and verify the transaction in PFRE, then complete the statutory submission on the official IGR portal.</p>
            <p class="mt-2 break-all text-xs text-gray-500">leaveandlicense.igrmaharashtra.gov.in</p>
        </div>
        <a href="https://leaveandlicense.igrmaharashtra.gov.in/" target="_blank" rel="noopener noreferrer" class="inline-flex shrink-0 items-center justify-center rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2">
            Open Leave and License 2.0
            <span class="ml-2" aria-hidden="true">↗</span>
        </a>
    </section>

    <section class="pfre-card p-5 sm:p-6">
        <h2 class="text-base font-semibold text-gray-900 dark:text-white">Choose the correct IGR portal by property district</h2>
        <p class="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">Apply the current rollout scope supplied for PFRE operations. The district, taluka and village are inherited from the parent Project 360 record; do not override them in the agreement. If the Project 360 location is incomplete, correct the parent project before creating or updating the agreement. The licensed premises district—not a party's residential district or the broker's office district—determines the portal.</p>
        <div class="mt-4 grid gap-3 sm:grid-cols-2">
            <div class="rounded-lg border border-sky-200 bg-sky-50 p-4 dark:border-sky-900 dark:bg-sky-950/30">
                <h3 class="font-semibold text-sky-950 dark:text-sky-100">eRegistration Leave &amp; Licence 2.0</h3>
                <p class="mt-1 text-sm text-sky-900 dark:text-sky-200">Mumbai City · Mumbai Suburban · Pune District</p>
                <a href="https://leaveandlicense.igrmaharashtra.gov.in/" target="_blank" rel="noopener noreferrer" class="mt-3 inline-block text-sm font-semibold underline">Open 2.0 portal ↗</a>
            </div>
            <div class="rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800">
                <h3 class="font-semibold text-gray-900 dark:text-white">eRegistration Leave &amp; Licence 1.9</h3>
                <p class="mt-1 text-sm text-gray-700 dark:text-gray-300">All remaining Maharashtra districts under the rollout rule currently provided to PFRE.</p>
                <a href="https://efilingigr.maharashtra.gov.in/ereg/" target="_blank" rel="noopener noreferrer" class="mt-3 inline-block text-sm font-semibold underline">Open 1.9 portal ↗</a>
            </div>
        </div>
        <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">The portal assignment is calculated from the selected property district and stored on the PFRECRM agreement as a routing snapshot. Reconfirm the district and the live IGR availability before starting each registration; rollout coverage can change.</p>
    </section>

    <section class="pfre-card p-5 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
                <h2 class="text-base font-semibold text-gray-900 dark:text-white">Registration workflow</h2>
                <p class="mt-1 text-sm text-gray-600 dark:text-gray-300">Follow the stages in order. Do not mark registration complete until the government portal confirms successful registration.</p>
            </div>
            <span class="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">Staff reference</span>
        </div>
        <ol class="mt-5 space-y-4">
            @foreach ([
                ['1', 'Open enquiry and link records', 'Identify the property and link the existing owner, tenant/licensee and witnesses from PFRE contacts. Search before creating a new contact.'],
                ['2', 'Collect and verify documents', 'Collect identity and contact details, ownership/property proof, full property address and written confirmation of all commercial terms.'],
                ['3', 'Prepare agreement particulars', 'Confirm residential/non-residential use, term, commencement date, monthly licence fee, refundable and non-refundable deposits, escalation, lock-in, notice, maintenance and utilities.'],
                ['4', 'Enter the government portal', 'Use Citizen Login and New Document Entry. Enter general information, property, licensor, licensee and witness details.'],
                ['5', 'Review and approve draft', 'Preview the generated agreement. Reconcile names, address, dates, rent, deposits and clauses with the parties’ written instructions before proceeding.'],
                ['6', 'Calculate and pay government charges', 'Use the official calculator and portal payment flow. Save the successful payment acknowledgement and avoid duplicate payment while a transaction is pending.'],
                ['7', 'Complete execution formalities', 'Coordinate each required party and witness for the portal-prescribed Aadhaar authentication, photograph, biometric and electronic consent/signature steps. Never handle another person’s OTP or biometric.'],
                ['8', 'Submit and track registration', 'Submit only after all mandatory steps and payments are successful. Record the application reference and monitor objections or status updates.'],
                ['9', 'Download and deliver', 'After successful registration, download the registered agreement, Index II when available and receipts. Verify the files before delivery to the parties.'],
                ['10', 'Complete post-registration closure', 'Handle police tenant information as a separate process. Store the acknowledgement and close the PFRE file only after the internal checklist is complete.'],
            ] as [$number, $heading, $description])
                <li class="flex gap-4">
                    <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-50 text-sm font-bold text-primary-700 dark:bg-primary-900/40 dark:text-primary-200">{{ $number }}</span>
                    <div class="min-w-0">
                        <h3 class="text-sm font-semibold text-gray-900 dark:text-white">{{ $heading }}</h3>
                        <p class="mt-1 text-sm leading-6 text-gray-600 dark:text-gray-300">{{ $description }}</p>
                    </div>
                </li>
            @endforeach
        </ol>
    </section>

    <section class="grid gap-4 lg:grid-cols-2">
        <div class="pfre-card p-5 sm:p-6">
            <h2 class="text-base font-semibold text-gray-900 dark:text-white">Pre-entry checklist</h2>
            <ul class="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-gray-600 dark:text-gray-300">
                <li>Owner/licensor identity and ownership authority checked.</li>
                <li>Tenant/licensee identity and contact information checked.</li>
                <li>Joint owners and additional licensees identified.</li>
                <li>Two eligible witnesses and their availability confirmed.</li>
                <li>Property address, building, society, wing, floor and unit checked.</li>
                <li>Rent, deposit, duration, start date, lock-in and notice terms approved in writing.</li>
            </ul>
        </div>
        <div class="pfre-card p-5 sm:p-6">
            <h2 class="text-base font-semibold text-gray-900 dark:text-white">Registration closure checklist</h2>
            <ul class="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-gray-600 dark:text-gray-300">
                <li>Draft approved by the parties.</li>
                <li>Stamp duty, registration fee and handling charge receipt saved.</li>
                <li>All required execution steps completed on the portal.</li>
                <li>Successful registration status verified.</li>
                <li>Registered agreement and Index II (if available) downloaded.</li>
                <li>Police intimation separately completed or tracked.</li>
                <li>Documents delivered and PFRE file closed.</li>
            </ul>
        </div>
    </section>

    <section class="pfre-card p-5 sm:p-6">
        <h2 class="text-base font-semibold text-gray-900 dark:text-white">Output documents and PFRECRM reconciliation</h2>
        <div class="mt-3 space-y-3 text-sm leading-6 text-gray-600 dark:text-gray-300">
            <div><strong class="text-gray-900 dark:text-white">Registered agreement:</strong> reconcile the execution date and place, licensor/licensee and any power-of-attorney representative, residential or other permitted use, licence term, monthly compensation, refundable deposit, payment trail, maintenance/utilities allocation, clauses, Schedule I property particulars, registration number and Sub-Registrar office. The sample's execution pages also show party/identifier execution timestamps and eKYC admission results; PFRECRM must track completion without storing Aadhaar numbers, OTPs, fingerprints or biometric images.</div>
            <div><strong class="text-gray-900 dark:text-white">Registration receipt:</strong> capture receipt number/date, document number, article type, village, presenter, stamp duty, registration fee, document-handling charges and GRN/PRN references. Keep each charge category separate for reconciliation; do not assume the sample's amounts apply to another transaction.</div>
            <div><strong class="text-gray-900 dark:text-white">Tenant Information for Police Records:</strong> reconcile property details, village/taluka/district, police station, licence period, licensor/licensee, permanent and previous address, permanent/previous police station and family-member details where the portal output contains them. Capture the generated report reference/time and the stated CCTNS availability date where available.</div>
            <div><strong class="text-gray-900 dark:text-white">Document handling:</strong> treat the registered agreement, receipt and police report as separate output artefacts with separate metadata and versioned document records. Verify QR/eSearch details using the IGR's official verification route. The sample states that its police tenant information becomes available in CCTNS on the next day of registration and cites a Maharashtra Police circular; treat that as the statement printed on this sample, not a universal service-level guarantee.</div>
        </div>
        <p class="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">The uploaded PDFs are completed transaction examples, not blank templates or proof that every IGR screen follows the same field sequence. Use them for output reconciliation only. The PFRE-approved agreement template will be added when supplied.</p>
    </section>

    <section class="pfre-card p-5 sm:p-6">
        <h2 class="text-base font-semibold text-gray-900 dark:text-white">Official reference links</h2>
        <div class="mt-3 grid gap-3 sm:grid-cols-2">
            <a class="text-sm font-medium text-primary-700 underline underline-offset-2 dark:text-primary-300" href="https://leaveandlicense.igrmaharashtra.gov.in/" target="_blank" rel="noopener noreferrer">Leave and License 2.0 portal ↗</a>
            <a class="text-sm font-medium text-primary-700 underline underline-offset-2 dark:text-primary-300" href="https://leaveandlicense.igrmaharashtra.gov.in/Fees/calculator_sd" target="_blank" rel="noopener noreferrer">Stamp duty calculator ↗</a>
            <a class="text-sm font-medium text-primary-700 underline underline-offset-2 dark:text-primary-300" href="https://leaveandlicense.igrmaharashtra.gov.in/pdf/L%26L%202.0%20V09-%20User%20Manual.pdf" target="_blank" rel="noopener noreferrer">IGR 2.0 user manual ↗</a>
            <a class="text-sm font-medium text-primary-700 underline underline-offset-2 dark:text-primary-300" href="https://igrmaharashtra.gov.in/" target="_blank" rel="noopener noreferrer">IGR Maharashtra ↗</a>
        </div>
    </section>

    <section class="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
        <h2 class="text-sm font-semibold text-amber-950 dark:text-amber-100">Integration boundary and data protection</h2>
        <p class="mt-1 text-sm leading-6 text-amber-900 dark:text-amber-200">This CRM page is an internal SOP and portal launch point. It does not submit agreements to IGR, perform Aadhaar authentication, capture biometrics or confirm government registration. Staff must complete those actions on the official portal. Do not store Aadhaar OTPs or biometric data in PFRECRM. Keep identity documents in approved private storage with restricted, audited access.</p>
        <p class="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">PFRE's agreement workspace accepts PDF, JPEG and PNG supporting files up to 15 MB. Documents are kept on a private disk and can be downloaded only through organisation-scoped, permission-gated routes. Archiving removes normal access but retains the file for controlled retention review. Before Production use, configure durable private object storage and test backups, restore and retention. Do not upload Aadhaar OTPs, biometric material, passwords or unnecessary identity data.</p>
        <p class="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">The workflow blocks Payment Confirmed until paid stamp-duty and registration-fee milestones cover the amounts recorded on the agreement. Executed requires an execution date; Submitted requires a government portal submission date; Successfully Registered requires a government registration number and registration date. Payment milestones are PFRE internal records only; they do not independently verify payment with IGR or a bank.</p>
    </section>
</div>
@endsection

<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Support\Str;

final class LeaveLicenseController extends BaseApiController
{
    private function igrPortalVersion(string $district): string
    {
        $district = mb_strtolower(trim($district));

        return in_array($district, ['mumbai city', 'mumbai suburban', 'pune', 'pune district'], true)
            ? '2.0'
            : '1.9';
    }

    private function projectLocationSnapshot(object $project): ?array
    {
        $district = trim((string) ($project->district ?? ''));
        if ($district === '') {
            return null;
        }

        return [
            'property_district' => $district,
            'igr_portal_version' => $this->igrPortalVersion($district),
            'village_name' => $project->village ?: null,
            'taluka_name' => $project->taluka ?: null,
        ];
    }

    private function tenant(Request $request): array
    {
        $tenant = $request->attributes->get('website_tenant');
        abort_unless(is_array($tenant) && !empty($tenant['organization_id']) && !empty($tenant['user_id']), 403);
        return $tenant;
    }

    public function properties(Request $request): JsonResponse
    {
        $tenant = $this->tenant($request);
        $properties = DB::table('public.properties as p')
            ->leftJoin('public.projects as pr', function ($join) {
                $join->on('pr.id', '=', 'p.project_id')->on('pr.organization_id', '=', 'p.organization_id');
            })
            ->where('p.organization_id', $tenant['organization_id'])
            ->where('p.is_deleted', false)
            ->orderBy('p.title')
            ->limit(200)
            ->get([
                'p.id', 'p.title', 'p.locality', 'p.project_id', 'pr.name as project_name',
                'pr.district as district', 'pr.taluka as taluka', 'pr.village as village',
            ]);

        return $this->sendResponse($properties, 'Properties available for Leave and Licence records.');
    }

    public function reminders(Request $request): JsonResponse
    {
        $tenant = $this->tenant($request);
        $days = max(1, min(180, $request->integer('days', 60)));
        $items = DB::table('public.leave_license_agreements as a')
            ->join('public.properties as p', function ($join) {
                $join->on('p.id', '=', 'a.property_id')->on('p.organization_id', '=', 'a.organization_id');
            })
            ->where('a.organization_id', $tenant['organization_id'])
            ->whereNull('a.deleted_at')
            ->whereNotIn('a.status', ['closed', 'cancelled'])
            ->whereNotNull('a.expiry_date')
            ->whereDate('a.expiry_date', '>=', now()->toDateString())
            ->whereDate('a.expiry_date', '<=', now()->addDays($days)->toDateString())
            ->select([
                'a.id', 'a.agreement_ref', 'a.status', 'a.expiry_date',
                'p.title as property_title', 'p.locality as property_locality',
                DB::raw('GREATEST(0, a.expiry_date - CURRENT_DATE) AS days_remaining'),
            ])
            ->orderBy('a.expiry_date')
            ->limit(100)
            ->get();

        return $this->sendResponse($items, 'Upcoming Leave and Licence expiries retrieved.');
    }

    public function pendingRegistration(Request $request): JsonResponse
    {
        $tenant = $this->tenant($request);
        $items = DB::table('public.leave_license_agreements as a')
            ->join('public.properties as p', function ($join) {
                $join->on('p.id', '=', 'a.property_id')->on('p.organization_id', '=', 'a.organization_id');
            })
            ->where('a.organization_id', $tenant['organization_id'])
            ->whereNull('a.deleted_at')
            ->whereIn('a.status', ['submitted', 'objection_correction'])
            ->select([
                'a.id', 'a.agreement_ref', 'a.status',
                'a.government_registration_number', 'a.government_portal_submitted_at',
                'a.updated_at', 'p.title as property_title', 'p.locality as property_locality',
                DB::raw('GREATEST(0, CURRENT_DATE - COALESCE(a.government_portal_submitted_at::date, a.updated_at::date)) AS days_pending'),
            ])
            ->orderByDesc('days_pending')
            ->orderBy('a.updated_at')
            ->limit(100)
            ->get();

        return $this->sendResponse($items, 'Pending government registration follow-ups retrieved.');
    }

    public function index(Request $request): JsonResponse
    {
        $tenant = $this->tenant($request);
        $limit = max(1, min(100, $request->integer('limit', 25)));

        $query = DB::table('public.leave_license_agreements as a')
            ->leftJoin('public.properties as p', function ($join) {
                $join->on('p.id', '=', 'a.property_id')->on('p.organization_id', '=', 'a.organization_id');
            })
            ->where('a.organization_id', $tenant['organization_id'])
            ->whereNull('a.deleted_at')
            ->select([
                'a.id', 'a.agreement_ref', 'a.agreement_type', 'a.status',
                'a.commencement_date', 'a.expiry_date', 'a.monthly_license_fee',
                'a.security_deposit', 'a.police_intimation_status', 'a.updated_at',
                'p.title as property_title', 'p.locality as property_locality',
            ])
            ->orderByDesc('a.updated_at');

        if ($request->filled('status')) {
            $query->where('a.status', $request->string('status')->toString());
        }

        return $this->sendResponse($query->limit($limit)->get(), 'Leave and Licence agreements retrieved.');
    }

    public function show(Request $request, string $agreementId): JsonResponse
    {
        $tenant = $this->tenant($request);
        $agreement = DB::table('public.leave_license_agreements')
            ->where('organization_id', $tenant['organization_id'])
            ->where('id', $agreementId)
            ->whereNull('deleted_at')
            ->first();

        if ($agreement === null) {
            return $this->sendError('Agreement not found.', [], 404);
        }

        $parties = DB::table('public.leave_license_parties')
            ->where('organization_id', $tenant['organization_id'])
            ->where('agreement_id', $agreementId)
            ->orderBy('party_role')->orderBy('sequence_no')->get();

        $events = DB::table('public.leave_license_events')
            ->where('organization_id', $tenant['organization_id'])
            ->where('agreement_id', $agreementId)
            ->orderByDesc('created_at')->limit(100)->get();

        $documents = DB::table('public.leave_license_documents')
            ->where('organization_id', $tenant['organization_id'])
            ->where('agreement_id', $agreementId)
            ->whereNull('deleted_at')
            // Identity-supporting documents require a dedicated restricted-access workflow.
            ->where('document_type', '<>', 'identity_supporting')
            ->select(['id', 'document_type', 'original_filename', 'mime_type', 'byte_size', 'created_at'])
            ->orderByDesc('created_at')->get();

        $payments = DB::table('public.leave_license_payments')
            ->where('organization_id', $tenant['organization_id'])
            ->where('agreement_id', $agreementId)
            ->orderByDesc('created_at')->get();

        return $this->sendResponse([
            'agreement' => $agreement,
            'parties' => $parties,
            'events' => $events,
            'documents' => $documents,
            'payments' => $payments,
        ], 'Leave and Licence agreement retrieved.');
    }

    public function store(Request $request): JsonResponse
    {
        $tenant = $this->tenant($request);
        $data = $request->validate([
            'property_id' => ['required', 'string', 'max:100'],
            'police_station_name' => ['nullable', 'string', 'max:160'],
            'agreement_type' => ['required', Rule::in(['standard', 'heavy_deposit', 'commercial', 'other'])],
            'commencement_date' => ['nullable', 'date'],
            'expiry_date' => ['nullable', 'date', 'after_or_equal:commencement_date'],
            'monthly_license_fee' => ['nullable', 'numeric', 'min:0', 'max:9999999999999.99'],
            'security_deposit' => ['nullable', 'numeric', 'min:0', 'max:9999999999999.99'],
            'lock_in_months' => ['nullable', 'integer', 'min:0', 'max:600'],
            'notice_period_days' => ['nullable', 'integer', 'min:0', 'max:3650'],
            'premises_use' => ['nullable', Rule::in(['residential','non_residential','mixed','other'])],
            'refundable_deposit_amount' => ['nullable', 'numeric', 'min:0', 'max:9999999999999.99'],
            'non_refundable_deposit_amount' => ['nullable', 'numeric', 'min:0', 'max:9999999999999.99'],
            'escalation_type' => ['nullable', Rule::in(['none','percentage','fixed_amount'])],
            'escalation_value' => ['nullable', 'numeric', 'min:0', 'max:9999999999999.99', 'required_if:escalation_type,percentage,fixed_amount'],
            'escalation_interval_months' => ['nullable', 'integer', 'min:1', 'max:600', 'required_if:escalation_type,percentage,fixed_amount'],
            'maintenance_responsibility' => ['nullable', Rule::in(['licensee','licensor','shared','as_agreed'])],
            'maintenance_amount' => ['nullable', 'numeric', 'min:0', 'max:9999999999999.99'],
            'utilities_responsibility' => ['nullable', Rule::in(['licensee','licensor','shared','as_agreed'])],
            'repairs_responsibility' => ['nullable', Rule::in(['licensee','licensor','shared','as_agreed'])],
            'permitted_use' => ['nullable', 'string', 'max:2000'],
            'charge_allocation' => ['nullable', 'array'],
            'charge_allocation.*' => ['nullable', Rule::in(['licensee','licensor','shared','as_agreed','not_applicable'])],
            'internal_notes' => ['nullable', 'string', 'max:5000'],
        ]);

        $property = DB::table('public.properties as p')
            ->leftJoin('public.projects as pr', function ($join) {
                $join->on('pr.id', '=', 'p.project_id')->on('pr.organization_id', '=', 'p.organization_id');
            })
            ->where('p.organization_id', $tenant['organization_id'])
            ->where('p.id', $data['property_id'])
            ->where('p.is_deleted', false)
            ->first([
                'p.id', 'p.project_id', 'pr.district as district',
                'pr.taluka as taluka', 'pr.village as village',
            ]);

        if ($property === null) {
            return $this->sendError('Property not found in the active organisation.', [], 422);
        }

        $location = $this->projectLocationSnapshot($property);
        if ($location === null) {
            return $this->sendError('Set the district on the parent Project 360 record before creating this Leave and Licence agreement.', [], 422);
        }

        $id = (string) \Illuminate\Support\Str::uuid();
        DB::transaction(function () use ($tenant, $data, $id, $location): void {
            DB::table('public.leave_license_agreements')->insert([
                'id' => $id,
                'organization_id' => $tenant['organization_id'],
                'property_id' => $data['property_id'],
                'property_district' => $location['property_district'],
                'igr_portal_version' => $location['igr_portal_version'],
                'village_name' => $location['village_name'],
                'taluka_name' => $location['taluka_name'],
                'police_station_name' => $data['police_station_name'] ?? null,
                'agreement_type' => $data['agreement_type'],
                'status' => 'draft',
                'commencement_date' => $data['commencement_date'] ?? null,
                'expiry_date' => $data['expiry_date'] ?? null,
                'monthly_license_fee' => $data['monthly_license_fee'] ?? null,
                'security_deposit' => $data['security_deposit'] ?? null,
                'lock_in_months' => $data['lock_in_months'] ?? null,
                'notice_period_days' => $data['notice_period_days'] ?? null,
                'premises_use' => $data['premises_use'] ?? 'residential',
                'refundable_deposit_amount' => $data['refundable_deposit_amount'] ?? null,
                'non_refundable_deposit_amount' => $data['non_refundable_deposit_amount'] ?? null,
                'escalation_type' => $data['escalation_type'] ?? 'none',
                'escalation_value' => $data['escalation_value'] ?? null,
                'escalation_interval_months' => $data['escalation_interval_months'] ?? null,
                'maintenance_responsibility' => $data['maintenance_responsibility'] ?? 'as_agreed',
                'maintenance_amount' => $data['maintenance_amount'] ?? null,
                'utilities_responsibility' => $data['utilities_responsibility'] ?? 'as_agreed',
                'repairs_responsibility' => $data['repairs_responsibility'] ?? 'as_agreed',
                'permitted_use' => $data['permitted_use'] ?? null,
                'charge_allocation' => json_encode($data['charge_allocation'] ?? new \stdClass()),
                'internal_notes' => $data['internal_notes'] ?? null,
                'created_by_user_id' => $tenant['user_id'],
                'assigned_to_user_id' => $tenant['user_id'],
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            DB::table('public.leave_license_events')->insert([
                'organization_id' => $tenant['organization_id'],
                'agreement_id' => $id,
                'event_type' => 'created',
                'to_status' => 'draft',
                'description' => 'Leave and Licence record created in PFRECRM.',
                'actor_user_id' => $tenant['user_id'],
                'created_at' => now(),
            ]);
        });

        return $this->sendResponse(['id' => $id, 'status' => 'draft'], 'Leave and Licence record created.', 201);
    }

    public function update(Request $request, string $agreementId): JsonResponse
    {
        $tenant = $this->tenant($request);
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(['data_ready','draft_reviewed','awaiting_payment','payment_confirmed','awaiting_execution','executed','submitted','objection_correction','successfully_registered','closed','cancelled'])],
            'agreement_ref' => ['sometimes', 'nullable', 'string', 'max:120'],
            'police_station_name' => ['sometimes', 'nullable', 'string', 'max:160'],
            'registration_receipt_number' => ['sometimes', 'nullable', 'string', 'max:120'],
            'registration_receipt_date' => ['sometimes', 'nullable', 'date'],
            'registration_document_number' => ['sometimes', 'nullable', 'string', 'max:120'],
            'registration_article_type' => ['sometimes', 'nullable', 'string', 'max:160'],
            'document_handling_charges' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:9999999999.99'],
            'government_grn_prn' => ['sometimes', 'nullable', 'string', 'max:120'],
            'police_report_reference' => ['sometimes', 'nullable', 'string', 'max:120'],
            'police_report_generated_at' => ['sometimes', 'nullable', 'date'],
            'cctns_available_on' => ['sometimes', 'nullable', 'date'],
            'execution_date' => ['sometimes', 'nullable', 'date'],
            'commencement_date' => ['sometimes', 'nullable', 'date'],
            'expiry_date' => ['sometimes', 'nullable', 'date', 'after_or_equal:commencement_date'],
            'monthly_license_fee' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'security_deposit' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'notice_period_days' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:3650'],
            'premises_use' => ['sometimes', Rule::in(['residential','non_residential','mixed','other'])],
            'refundable_deposit_amount' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:9999999999999.99'],
            'non_refundable_deposit_amount' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:9999999999999.99'],
            'escalation_type' => ['sometimes', Rule::in(['none','percentage','fixed_amount'])],
            'escalation_value' => ['nullable', 'numeric', 'min:0', 'max:9999999999999.99', 'required_if:escalation_type,percentage,fixed_amount'],
            'escalation_interval_months' => ['nullable', 'integer', 'min:1', 'max:600', 'required_if:escalation_type,percentage,fixed_amount'],
            'maintenance_responsibility' => ['sometimes', Rule::in(['licensee','licensor','shared','as_agreed'])],
            'maintenance_amount' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:9999999999999.99'],
            'utilities_responsibility' => ['sometimes', Rule::in(['licensee','licensor','shared','as_agreed'])],
            'repairs_responsibility' => ['sometimes', Rule::in(['licensee','licensor','shared','as_agreed'])],
            'permitted_use' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'charge_allocation' => ['sometimes', 'array'],
            'charge_allocation.*' => ['nullable', Rule::in(['licensee','licensor','shared','as_agreed','not_applicable'])],
            'stamp_duty_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'registration_fee' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'government_registration_number' => ['sometimes', 'nullable', 'string', 'max:120'],
            'sub_registrar_office' => ['sometimes', 'nullable', 'string', 'max:255'],
            'government_payment_reference' => ['sometimes', 'nullable', 'string', 'max:120'],
            'government_portal_submitted_at' => ['sometimes', 'nullable', 'date'],
            'government_registered_at' => ['sometimes', 'nullable', 'date'],
            'police_intimation_status' => ['sometimes', Rule::in(['not_started','pending','submitted','acknowledged','not_required'])],
            'police_intimation_reference' => ['sometimes', 'nullable', 'string', 'max:120'],
            'police_intimation_submitted_at' => ['sometimes', 'nullable', 'date'],
            'internal_notes' => ['sometimes', 'nullable', 'string', 'max:5000'],
        ]);

        $current = DB::table('public.leave_license_agreements as a')
            ->join('public.properties as p', function ($join) {
                $join->on('p.id', '=', 'a.property_id')->on('p.organization_id', '=', 'a.organization_id');
            })
            ->leftJoin('public.projects as pr', function ($join) {
                $join->on('pr.id', '=', 'p.project_id')->on('pr.organization_id', '=', 'p.organization_id');
            })
            ->where('a.organization_id', $tenant['organization_id'])
            ->where('a.id', $agreementId)
            ->whereNull('a.deleted_at')
            ->where('p.is_deleted', false)
            ->first([
                'a.status', 'a.government_registration_number', 'a.stamp_duty_amount', 'a.registration_fee',
                'a.execution_date', 'a.government_portal_submitted_at', 'a.government_registered_at',
                'pr.district as project_district', 'pr.taluka as project_taluka', 'pr.village as project_village',
            ]);

        if ($current === null) {
            return $this->sendError('Agreement not found.', [], 404);
        }

        $location = $this->projectLocationSnapshot((object) [
            'district' => $current->project_district,
            'taluka' => $current->project_taluka,
            'village' => $current->project_village,
        ]);
        if ($location === null) {
            return $this->sendError('Set the district on the parent Project 360 record before updating this Leave and Licence agreement.', [], 422);
        }

        if (isset($data['status']) && $data['status'] !== $current->status) {
            $transitions = [
                'draft' => ['data_ready', 'cancelled'],
                'data_ready' => ['draft_reviewed', 'draft', 'cancelled'],
                'draft_reviewed' => ['awaiting_payment', 'data_ready', 'cancelled'],
                'awaiting_payment' => ['payment_confirmed', 'draft_reviewed', 'cancelled'],
                'payment_confirmed' => ['awaiting_execution', 'awaiting_payment', 'cancelled'],
                'awaiting_execution' => ['executed', 'payment_confirmed', 'cancelled'],
                'executed' => ['submitted', 'awaiting_execution', 'cancelled'],
                'submitted' => ['objection_correction', 'successfully_registered'],
                'objection_correction' => ['submitted', 'executed'],
                'successfully_registered' => ['closed'],
                'closed' => [],
                'cancelled' => [],
            ];
            if (!in_array($data['status'], $transitions[$current->status] ?? [], true)) {
                return $this->sendError('This status transition is not permitted.', [], 422);
            }
            if ($data['status'] === 'payment_confirmed') {
                $paidTotals = DB::table('public.leave_license_payments')
                    ->where('organization_id', $tenant['organization_id'])
                    ->where('agreement_id', $agreementId)
                    ->where('payment_status', 'paid')
                    ->selectRaw('payment_category, SUM(amount) AS paid_total')
                    ->groupBy('payment_category')
                    ->pluck('paid_total', 'payment_category');

                $paymentError = $this->paymentCoverageError($current, $paidTotals->all());
                if ($paymentError !== null) {
                    return $this->sendError($paymentError, [], 422);
                }
            }
            if ($data['status'] === 'executed'
                && empty($data['execution_date'])
                && empty($current->execution_date)) {
                return $this->sendError('Enter the execution date before marking this agreement executed.', [], 422);
            }
            if ($data['status'] === 'submitted'
                && empty($data['government_portal_submitted_at'])
                && empty($current->government_portal_submitted_at)) {
                return $this->sendError('Record the government portal submission date before marking this agreement submitted.', [], 422);
            }
            if ($data['status'] === 'successfully_registered') {
                if (empty($data['government_registration_number']) && empty($current->government_registration_number)) {
                    return $this->sendError('Enter the government registration number before marking this agreement successfully registered.', [], 422);
                }
                if (empty($data['government_registered_at']) && empty($current->government_registered_at)) {
                    return $this->sendError('Record the government registration date before marking this agreement successfully registered.', [], 422);
                }
            }
        }

        DB::transaction(function () use ($tenant, $data, $agreementId, $current, $location): void {
            $lockedAgreement = DB::table('public.leave_license_agreements')
                ->where('organization_id', $tenant['organization_id'])
                ->where('id', $agreementId)
                ->whereNull('deleted_at')
                ->lockForUpdate()
                ->first(['status', 'stamp_duty_amount', 'registration_fee']);

            if ($lockedAgreement === null) {
                abort(404, 'Agreement not found.');
            }
            if ($lockedAgreement->status !== $current->status) {
                abort(409, 'The agreement changed while this update was being prepared. Reload it and retry.');
            }

            if (($data['status'] ?? null) === 'payment_confirmed') {
                $paidTotals = DB::table('public.leave_license_payments')
                    ->where('organization_id', $tenant['organization_id'])
                    ->where('agreement_id', $agreementId)
                    ->where('payment_status', 'paid')
                    ->selectRaw('payment_category, SUM(amount) AS paid_total')
                    ->groupBy('payment_category')
                    ->pluck('paid_total', 'payment_category');

                $paymentAgreement = (object) [
                    'stamp_duty_amount' => $data['stamp_duty_amount'] ?? $lockedAgreement->stamp_duty_amount,
                    'registration_fee' => $data['registration_fee'] ?? $lockedAgreement->registration_fee,
                ];
                $paymentError = $this->paymentCoverageError($paymentAgreement, $paidTotals->all());
                if ($paymentError !== null) {
                    abort(422, $paymentError);
                }
            }

            $changes = $data;
            $changes['property_district'] = $location['property_district'];
            $changes['igr_portal_version'] = $location['igr_portal_version'];
            $changes['village_name'] = $location['village_name'];
            $changes['taluka_name'] = $location['taluka_name'];
            if (array_key_exists('charge_allocation', $changes)) {
                $changes['charge_allocation'] = json_encode($changes['charge_allocation']);
            }
            $changes['updated_at'] = now();
            DB::table('public.leave_license_agreements')
                ->where('organization_id', $tenant['organization_id'])
                ->where('id', $agreementId)
                ->update($changes);

            if (isset($data['status']) && $data['status'] !== $current->status) {
                DB::table('public.leave_license_events')->insert([
                    'organization_id' => $tenant['organization_id'],
                    'agreement_id' => $agreementId,
                    'event_type' => 'status_changed',
                    'from_status' => $current->status,
                    'to_status' => $data['status'],
                    'description' => 'Agreement workflow status updated.',
                    'actor_user_id' => $tenant['user_id'],
                    'created_at' => now(),
                ]);
            }

            $detailKeys = array_values(array_diff(array_keys($data), ['status']));
            if ($detailKeys !== []) {
                DB::table('public.leave_license_events')->insert([
                    'organization_id' => $tenant['organization_id'],
                    'agreement_id' => $agreementId,
                    'event_type' => 'details_updated',
                    'description' => 'Agreement particulars, registration or police-intimation details updated.',
                    'metadata' => json_encode(['updated_fields' => $detailKeys]),
                    'actor_user_id' => $tenant['user_id'],
                    'created_at' => now(),
                ]);
            }
        });

        return $this->sendResponse(['id' => $agreementId], 'Leave and Licence record updated.');
    }

    private function moneyToCents(mixed $amount): int
    {
        $normalized = number_format((float) $amount, 2, '.', '');
        [$whole, $fraction] = array_pad(explode('.', $normalized, 2), 2, '00');

        return ((int) $whole * 100) + (int) str_pad(substr($fraction, 0, 2), 2, '0');
    }

    private function paymentRefundBlocked(string $agreementStatus): bool
    {
        return in_array($agreementStatus, [
            'payment_confirmed',
            'awaiting_execution',
            'executed',
            'submitted',
            'objection_correction',
            'successfully_registered',
            'closed',
        ], true);
    }

    private function paymentCoverageError(object $agreement, array $paidTotals): ?string
    {
        foreach ([
            'stamp_duty' => $agreement->stamp_duty_amount ?? null,
            'registration_fee' => $agreement->registration_fee ?? null,
        ] as $category => $requiredAmount) {
            if ($requiredAmount === null) {
                return 'Record the assessed stamp duty and registration fee amounts before confirming payment.';
            }
            if ($this->moneyToCents($paidTotals[$category] ?? '0') < $this->moneyToCents($requiredAmount)) {
                return 'Payment confirmation is blocked: paid ' . str_replace('_', ' ', $category) . ' milestones must cover the recorded agreement amount.';
            }
        }

        return null;
    }

    private function privateDocumentStorageReady(): bool
    {
        $disk = config('filesystems.disks.leave_license_private', []);
        $driver = $disk['driver'] ?? 'local';

        if (app()->environment('production')) {
            return $driver === 's3'
                && !empty($disk['bucket'])
                && !empty($disk['region']);
        }

        return in_array($driver, ['local', 's3'], true);
    }

    private function documentDisk(): string
    {
        return 'leave_license_private';
    }

    public function uploadDocument(Request $request, string $agreementId): JsonResponse
    {
        $tenant = $this->tenant($request);
        if (!$this->privateDocumentStorageReady()) {
            return $this->sendError('Private document storage is not configured for this runtime. Configure durable S3-compatible private storage before uploading.', [], 503);
        }
        $data = $request->validate([
            'document_type' => ['required', Rule::in(['draft_agreement','executed_agreement','registration_receipt','index_ii','payment_receipt','police_intimation','other'])],
            'file' => ['required', 'file', 'max:15360', 'mimes:pdf,jpg,jpeg,png'],
        ]);

        $agreementExists = DB::table('public.leave_license_agreements')
            ->where('organization_id', $tenant['organization_id'])
            ->where('id', $agreementId)
            ->whereNull('deleted_at')
            ->exists();
        if (!$agreementExists) {
            return $this->sendError('Agreement not found.', [], 404);
        }

        $file = $data['file'];
        $mimeType = $file->getMimeType();
        $extensions = [
            'application/pdf' => 'pdf',
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
        ];
        if (!isset($extensions[$mimeType])) {
            return $this->sendError('Only genuine PDF, JPEG and PNG documents are accepted.', [], 422);
        }

        $documentId = (string) Str::uuid();
        $directory = 'organizations/' . $tenant['organization_id'] . '/agreements/' . $agreementId;
        $storageKey = $directory . '/' . $documentId . '.' . $extensions[$mimeType];
        $disk = Storage::disk($this->documentDisk());
        $stored = $disk->putFileAs($directory, $file, basename($storageKey), ['visibility' => 'private']);
        if ($stored === false) {
            return $this->sendError('The document could not be stored. Check private storage configuration.', [], 500);
        }

        try {
            DB::transaction(function () use ($tenant, $agreementId, $data, $file, $mimeType, $documentId, $storageKey): void {
                DB::table('public.leave_license_documents')->insert([
                    'id' => $documentId,
                    'organization_id' => $tenant['organization_id'],
                    'agreement_id' => $agreementId,
                    'document_type' => $data['document_type'],
                    'storage_key' => $storageKey,
                    'original_filename' => mb_substr(str_replace(["\r", "\n", "\0"], '', basename($file->getClientOriginalName())), 0, 255),
                    'mime_type' => $mimeType,
                    'byte_size' => $file->getSize(),
                    'sha256_checksum' => hash_file('sha256', $file->getRealPath()),
                    'uploaded_by_user_id' => $tenant['user_id'],
                    'created_at' => now(),
                ]);

                DB::table('public.leave_license_events')->insert([
                    'organization_id' => $tenant['organization_id'],
                    'agreement_id' => $agreementId,
                    'event_type' => 'document_uploaded',
                    'description' => 'A Leave and Licence document was uploaded.',
                    'metadata' => json_encode(['document_id' => $documentId, 'document_type' => $data['document_type']]),
                    'actor_user_id' => $tenant['user_id'],
                    'created_at' => now(),
                ]);
            });
        } catch (\Throwable $exception) {
            $disk->delete($storageKey);
            throw $exception;
        }

        return $this->sendResponse(['id' => $documentId, 'document_type' => $data['document_type']], 'Private agreement document uploaded.', 201);
    }

    public function downloadDocument(Request $request, string $agreementId, string $documentId)
    {
        $tenant = $this->tenant($request);
        if (!$this->privateDocumentStorageReady()) {
            return $this->sendError('Private document storage is not configured for this runtime.', [], 503);
        }
        $document = DB::table('public.leave_license_documents')
            ->where('organization_id', $tenant['organization_id'])
            ->where('agreement_id', $agreementId)
            ->where('id', $documentId)
            ->whereNull('deleted_at')
            // Never expose identity-supporting files through the general CRM document permission.
            ->where('document_type', '<>', 'identity_supporting')
            ->first(['storage_key', 'original_filename', 'mime_type']);

        if ($document === null) {
            return $this->sendError('Agreement document not found.', [], 404);
        }

        $disk = Storage::disk($this->documentDisk());
        if (!$disk->exists($document->storage_key)) {
            return $this->sendError('The stored document is unavailable. Contact an administrator.', [], 404);
        }

        return $disk->download($document->storage_key, $document->original_filename, [
            'Content-Type' => $document->mime_type,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
            'Pragma' => 'no-cache',
        ]);
    }

    public function deleteDocument(Request $request, string $agreementId, string $documentId): JsonResponse
    {
        $tenant = $this->tenant($request);
        $document = DB::table('public.leave_license_documents')
            ->where('organization_id', $tenant['organization_id'])
            ->where('agreement_id', $agreementId)
            ->where('id', $documentId)
            ->whereNull('deleted_at')
            ->first(['id']);

        if ($document === null) {
            return $this->sendError('Agreement document not found.', [], 404);
        }

        DB::transaction(function () use ($tenant, $agreementId, $documentId): void {
            DB::table('public.leave_license_documents')
                ->where('organization_id', $tenant['organization_id'])
                ->where('agreement_id', $agreementId)
                ->where('id', $documentId)
                ->whereNull('deleted_at')
                ->update(['deleted_at' => now()]);

            DB::table('public.leave_license_events')->insert([
                'organization_id' => $tenant['organization_id'],
                'agreement_id' => $agreementId,
                'event_type' => 'document_archived',
                'description' => 'A Leave and Licence document was archived.',
                'metadata' => json_encode(['document_id' => $documentId]),
                'actor_user_id' => $tenant['user_id'],
                'created_at' => now(),
            ]);
        });

        return $this->sendResponse(['id' => $documentId, 'archived' => true], 'Agreement document archived.');
    }

    public function storePayment(Request $request, string $agreementId): JsonResponse
    {
        $tenant = $this->tenant($request);
        $data = $request->validate([
            'payment_category' => ['required', Rule::in(['stamp_duty','registration_fee','police_verification','service_charge','other'])],
            'amount' => ['required', 'numeric', 'gt:0', 'max:9999999999999.99'],
            'payment_status' => ['required', Rule::in(['pending','paid','failed','refunded'])],
            'payment_method' => ['nullable', Rule::in(['online','upi','bank_transfer','cash','card','cheque','other'])],
            'payment_reference' => ['nullable', 'string', 'max:120'],
            'paid_at' => ['nullable', 'date', 'required_if:payment_status,paid'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $agreementExists = DB::table('public.leave_license_agreements')
            ->where('organization_id', $tenant['organization_id'])
            ->where('id', $agreementId)->whereNull('deleted_at')->exists();
        if (!$agreementExists) {
            return $this->sendError('Agreement not found.', [], 404);
        }

        $paymentId = (string) Str::uuid();
        DB::transaction(function () use ($tenant, $agreementId, $data, $paymentId): void {
            $agreement = DB::table('public.leave_license_agreements')
                ->where('organization_id', $tenant['organization_id'])
                ->where('id', $agreementId)
                ->whereNull('deleted_at')
                ->lockForUpdate()
                ->first(['status']);

            if ($agreement === null) {
                abort(404, 'Agreement not found.');
            }
            if ($agreement->status !== 'awaiting_payment') {
                abort(409, 'Payment milestones can only be recorded while the agreement is Awaiting Payment.');
            }

            DB::table('public.leave_license_payments')->insert([
                'id' => $paymentId,
                'organization_id' => $tenant['organization_id'],
                'agreement_id' => $agreementId,
                'payment_category' => $data['payment_category'],
                'amount' => $data['amount'],
                'payment_status' => $data['payment_status'],
                'payment_method' => $data['payment_method'] ?? null,
                'payment_reference' => $data['payment_reference'] ?? null,
                'paid_at' => $data['paid_at'] ?? null,
                'notes' => $data['notes'] ?? null,
                'recorded_by_user_id' => $tenant['user_id'],
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            DB::table('public.leave_license_events')->insert([
                'organization_id' => $tenant['organization_id'],
                'agreement_id' => $agreementId,
                'event_type' => 'payment_recorded',
                'description' => 'Agreement payment milestone recorded.',
                'metadata' => json_encode([
                    'payment_id' => $paymentId,
                    'category' => $data['payment_category'],
                    'amount' => $data['amount'],
                    'status' => $data['payment_status'],
                ]),
                'actor_user_id' => $tenant['user_id'],
                'created_at' => now(),
            ]);
        });

        return $this->sendResponse(['id' => $paymentId], 'Payment milestone recorded.', 201);
    }

    public function updatePayment(Request $request, string $agreementId, string $paymentId): JsonResponse
    {
        $tenant = $this->tenant($request);
        $data = $request->validate([
            'payment_status' => ['sometimes', Rule::in(['pending','paid','failed','refunded'])],
            'payment_method' => ['sometimes', 'nullable', Rule::in(['online','upi','bank_transfer','cash','card','cheque','other'])],
            'payment_reference' => ['sometimes', 'nullable', 'string', 'max:120'],
            'paid_at' => ['sometimes', 'nullable', 'date'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:2000'],
        ]);

        $current = DB::table('public.leave_license_payments as pay')
            ->join('public.leave_license_agreements as agreement', function ($join) {
                $join->on('agreement.organization_id', '=', 'pay.organization_id')
                    ->on('agreement.id', '=', 'pay.agreement_id');
            })
            ->where('pay.organization_id', $tenant['organization_id'])
            ->where('pay.agreement_id', $agreementId)
            ->where('pay.id', $paymentId)
            ->whereNull('agreement.deleted_at')
            ->first([
                'pay.payment_status',
                'pay.paid_at',
                'agreement.status as agreement_status',
            ]);
        if ($current === null) {
            return $this->sendError('Payment milestone not found.', [], 404);
        }

        $nextStatus = $data['payment_status'] ?? $current->payment_status;
        $allowed = [
            'pending' => ['pending', 'paid', 'failed'],
            'paid' => ['paid', 'refunded'],
            'failed' => ['failed', 'pending'],
            'refunded' => ['refunded'],
        ];
        if (!in_array($nextStatus, $allowed[$current->payment_status] ?? [], true)) {
            return $this->sendError('This payment status transition is not permitted.', [], 422);
        }
        if ($nextStatus === 'refunded' && $this->paymentRefundBlocked($current->agreement_status)) {
            return $this->sendError('Return the agreement to Awaiting Payment before refunding a milestone; later execution and registration stages must not be silently invalidated.', [], 422);
        }
        $effectivePaidAt = array_key_exists('paid_at', $data) ? $data['paid_at'] : $current->paid_at;
        if ($nextStatus === 'paid' && empty($effectivePaidAt)) {
            return $this->sendError('Enter the payment date before marking this milestone as paid.', [], 422);
        }

        DB::transaction(function () use ($tenant, $agreementId, $paymentId, $data, $current, $nextStatus): void {
            $agreement = DB::table('public.leave_license_agreements')
                ->where('organization_id', $tenant['organization_id'])
                ->where('id', $agreementId)
                ->whereNull('deleted_at')
                ->lockForUpdate()
                ->first(['status']);

            if ($agreement === null) {
                abort(404, 'Agreement not found.');
            }

            $lockedPayment = DB::table('public.leave_license_payments')
                ->where('organization_id', $tenant['organization_id'])
                ->where('agreement_id', $agreementId)
                ->where('id', $paymentId)
                ->lockForUpdate()
                ->first(['payment_status', 'paid_at']);

            if ($lockedPayment === null) {
                abort(404, 'Payment milestone not found.');
            }
            if ($lockedPayment->payment_status !== $current->payment_status) {
                abort(409, 'The payment milestone changed while this update was being prepared. Reload it and retry.');
            }
            if ($nextStatus === 'refunded' && $this->paymentRefundBlocked($agreement->status)) {
                abort(422, 'Return the agreement to Awaiting Payment before refunding a milestone; later execution and registration stages must not be silently invalidated.');
            }
            $effectivePaidAt = array_key_exists('paid_at', $data) ? $data['paid_at'] : $lockedPayment->paid_at;
            if ($nextStatus === 'paid' && empty($effectivePaidAt)) {
                abort(422, 'Enter the payment date before marking this milestone as paid.');
            }

            $changes = $data;
            $changes['updated_at'] = now();
            DB::table('public.leave_license_payments')
                ->where('organization_id', $tenant['organization_id'])
                ->where('agreement_id', $agreementId)
                ->where('id', $paymentId)
                ->update($changes);

            DB::table('public.leave_license_events')->insert([
                'organization_id' => $tenant['organization_id'],
                'agreement_id' => $agreementId,
                'event_type' => 'payment_updated',
                'description' => 'Agreement payment milestone updated.',
                'metadata' => json_encode([
                    'payment_id' => $paymentId,
                    'from_status' => $current->payment_status,
                    'to_status' => $nextStatus,
                    'updated_fields' => array_keys($data),
                ]),
                'actor_user_id' => $tenant['user_id'],
                'created_at' => now(),
            ]);
        });

        return $this->sendResponse(['id' => $paymentId, 'payment_status' => $nextStatus], 'Payment milestone updated.');
    }

    public function addParty(Request $request, string $agreementId): JsonResponse
    {
        $tenant = $this->tenant($request);
        $data = $request->validate([
            'contact_id' => ['nullable', 'string', 'max:100'],
            'party_role' => ['required', Rule::in(['licensor','licensee','witness','broker','authorized_signatory'])],
            'party_kind' => ['required', Rule::in(['individual','company','partnership','other'])],
            'display_name' => ['required', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            'address' => ['nullable', 'string', 'max:2000'],
        ]);

        $agreementExists = DB::table('public.leave_license_agreements')
            ->where('organization_id', $tenant['organization_id'])
            ->where('id', $agreementId)->whereNull('deleted_at')->exists();
        if (!$agreementExists) {
            return $this->sendError('Agreement not found.', [], 404);
        }

        if (!empty($data['contact_id'])) {
            $contactExists = DB::table('public.contacts')
                ->where('organization_id', $tenant['organization_id'])
                ->where('id', $data['contact_id'])->whereNull('deleted_at')->exists();
            if (!$contactExists) {
                return $this->sendError('Contact not found in the active organisation.', [], 422);
            }
        }

        $partyId = (string) \Illuminate\Support\Str::uuid();
        DB::transaction(function () use ($tenant, $agreementId, $data, $partyId): void {
            DB::table('public.leave_license_parties')->insert([
                'id' => $partyId,
                'organization_id' => $tenant['organization_id'],
                'agreement_id' => $agreementId,
                'contact_id' => $data['contact_id'] ?? null,
                'party_role' => $data['party_role'],
                'party_kind' => $data['party_kind'],
                'display_name' => $data['display_name'],
                'email' => $data['email'] ?? null,
                'phone' => $data['phone'] ?? null,
                'address' => $data['address'] ?? null,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('public.leave_license_events')->insert([
                'organization_id' => $tenant['organization_id'],
                'agreement_id' => $agreementId,
                'event_type' => 'party_added',
                'description' => 'Agreement party added: ' . $data['party_role'],
                'metadata' => json_encode(['party_id' => $partyId, 'contact_linked' => !empty($data['contact_id'])]),
                'actor_user_id' => $tenant['user_id'],
                'created_at' => now(),
            ]);
        });

        return $this->sendResponse(['id' => $partyId], 'Agreement party added.', 201);
    }
}

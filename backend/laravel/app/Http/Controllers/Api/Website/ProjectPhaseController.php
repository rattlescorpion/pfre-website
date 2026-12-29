<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Repositories\Neon\ProjectPhaseRepository;
use App\Services\Shared\CacheService;
use App\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class ProjectPhaseController extends BaseApiController
{
    public function __construct(private CacheService $cache)
    {
    }

    public function index(Request $request, string $projectId, TenantContext $tenant, ProjectPhaseRepository $phases): JsonResponse
    {
        $limit = filter_var($request->query('limit', '100'), FILTER_VALIDATE_INT);
        if ($limit === false || $limit < 1 || $limit > 200) {
            return $this->sendError('Limit must be between 1 and 200.', [], 400);
        }
        if (!$this->projectExists($projectId, $tenant->organizationId())) {
            return $this->sendError('Project not found.', [], 404);
        }
        return $this->sendResponse($phases->forProject($projectId, $limit), 'Project phases retrieved.');
    }

    public function store(Request $request, string $projectId, TenantContext $tenant, ProjectPhaseRepository $phases): JsonResponse
    {
        $data = $request->validate([
            'phase_name' => ['required', 'string', 'max:180'],
            'phase_number' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:9999'],
            'phase_status' => ['sometimes', 'in:unknown,proposed,registered,under_construction,completed,on_hold,cancelled'],
            'promoter_company_id' => ['sometimes', 'nullable', 'uuid'],
            'rera_authority' => ['sometimes', 'string', 'max:120'],
            'rera_registration_number' => ['sometimes', 'nullable', 'string', 'max:120'],
            'rera_registration_date' => ['sometimes', 'nullable', 'date'],
            'commencement_date' => ['sometimes', 'nullable', 'date'],
            'proposed_completion_date' => ['sometimes', 'nullable', 'date'],
            'actual_completion_date' => ['sometimes', 'nullable', 'date'],
            'possession_date' => ['sometimes', 'nullable', 'date'],
            'source_reference' => ['sometimes', 'nullable', 'string', 'max:255'],
            'verification_status' => ['sometimes', 'in:unverified,reported,document_verified,government_record_verified,disputed'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);
        $organizationId = $tenant->organizationId();
        if (!$this->projectExists($projectId, $organizationId)) {
            return $this->sendError('Project not found.', [], 404);
        }
        if (!empty($data['promoter_company_id']) && !DB::table('companies')->where('organization_id', $organizationId)->where('id', $data['promoter_company_id'])->whereNull('deleted_at')->exists()) {
            return $this->sendError('Promoter company not found in this organization.', [], 422);
        }
        $id = (string) Str::uuid();
        $now = now();
        DB::table('project_phases')->insert($data + [
            'id' => $id, 'organization_id' => $organizationId, 'project_id' => $projectId,
            'phase_status' => 'unknown', 'rera_authority' => 'MahaRERA',
            'verification_status' => 'unverified', 'created_at' => $now, 'updated_at' => $now,
        ]);
        $this->invalidateProjectCaches($organizationId);
        return $this->sendResponse($phases->detail($id), 'Project phase created.', 201);
    }

    public function storeApproval(Request $request, string $phaseId, TenantContext $tenant, ProjectPhaseRepository $phases): JsonResponse
    {
        $data = $request->validate([
            'approval_type' => ['required', 'string', 'max:120'],
            'issuing_authority' => ['required', 'string', 'max:180'],
            'reference_number' => ['sometimes', 'nullable', 'string', 'max:160'],
            'issued_on' => ['sometimes', 'nullable', 'date'],
            'valid_until' => ['sometimes', 'nullable', 'date'],
            'status' => ['sometimes', 'in:pending,approved,rejected,expired,revoked,unknown'],
            'verification_status' => ['sometimes', 'in:unverified,reported,document_verified,government_record_verified,disputed'],
            'document_ref' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'source_reference' => ['sometimes', 'nullable', 'string', 'max:255'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);
        if ($phases->find($phaseId) === null) return $this->sendError('Project phase not found.', [], 404);
        $now = now();
        $id = DB::table('project_phase_approvals')->insertGetId($data + [
            'organization_id' => $tenant->organizationId(), 'phase_id' => $phaseId,
            'status' => 'pending', 'verification_status' => 'unverified',
            'created_at' => $now, 'updated_at' => $now,
        ]);
        $this->invalidateProjectCaches($tenant->organizationId());
        $approval = DB::table('project_phase_approvals')->where('organization_id', $tenant->organizationId())->where('id', $id)->first();
        return $this->sendResponse((array) $approval, 'Approval record created.', 201);
    }

    public function storeProfessional(Request $request, string $phaseId, TenantContext $tenant, ProjectPhaseRepository $phases): JsonResponse
    {
        $data = $request->validate([
            'contact_id' => ['sometimes', 'nullable', 'string', 'max:64'],
            'company_id' => ['sometimes', 'nullable', 'uuid'],
            'professional_role' => ['required', 'string', 'max:120'],
            'registration_number' => ['sometimes', 'nullable', 'string', 'max:120'],
            'valid_from' => ['sometimes', 'nullable', 'date'],
            'valid_to' => ['sometimes', 'nullable', 'date'],
            'verification_status' => ['sometimes', 'in:unverified,reported,document_verified,government_record_verified,disputed'],
            'source_reference' => ['sometimes', 'nullable', 'string', 'max:255'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);
        if ($phases->find($phaseId) === null) return $this->sendError('Project phase not found.', [], 404);
        $hasContact = !empty($data['contact_id']);
        $hasCompany = !empty($data['company_id']);
        if ($hasContact === $hasCompany) return $this->sendError('Select exactly one existing contact or company.', [], 422);
        $org = $tenant->organizationId();
        if ($hasContact && !DB::table('contacts')->where('organization_id', $org)->where('id', $data['contact_id'])->whereNull('deleted_at')->exists()) {
            return $this->sendError('Professional contact not found in this organization.', [], 422);
        }
        if ($hasCompany && !DB::table('companies')->where('organization_id', $org)->where('id', $data['company_id'])->whereNull('deleted_at')->exists()) {
            return $this->sendError('Professional company not found in this organization.', [], 422);
        }
        $id = DB::table('project_phase_professional_links')->insertGetId($data + [
            'organization_id' => $org, 'phase_id' => $phaseId,
            'verification_status' => 'unverified', 'created_at' => now(),
        ]);
        $this->invalidateProjectCaches($org);
        $link = DB::table('project_phase_professional_links')->where('organization_id', $org)->where('id', $id)->first();
        return $this->sendResponse((array) $link, 'Professional link created.', 201);
    }

    private function invalidateProjectCaches(string $organizationId): void
    {
        DB::afterCommit(function () use ($organizationId): void {
            $this->cache->invalidateTenantGroup($organizationId, 'projects');
            $this->cache->invalidateTenantGroup($organizationId, 'project_structure');
        });
    }

    private function projectExists(string $projectId, string $organizationId): bool
    {
        return DB::table('projects')->where('organization_id', $organizationId)->where('id', $projectId)->exists();
    }
}

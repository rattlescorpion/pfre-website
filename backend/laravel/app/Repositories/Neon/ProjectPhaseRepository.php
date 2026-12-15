<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class ProjectPhaseRepository extends TenantScopedReadRepository
{
    protected string $table = 'project_phases';
    protected ?string $softDeleteColumn = 'deleted_at';

    /** @return array<int, array<string, mixed>> */
    public function forProject(string $projectId, int $limit = 100): array
    {
        $this->assertLimit($limit);
        return $this->query()->where('project_id', $projectId)
            ->orderBy('phase_number')->orderBy('phase_name')->limit($limit)
            ->get()->map(fn (object $phase): array => $this->withRelations((array) $phase))->all();
    }

    public function detail(string $phaseId): ?array
    {
        $phase = $this->find($phaseId);
        return $phase === null ? null : $this->withRelations($phase);
    }

    /** @return array<string, mixed> */
    private function withRelations(array $phase): array
    {
        $organizationId = $this->tenant->organizationId();
        $phase['approvals'] = DB::table('project_phase_approvals')
            ->where('organization_id', $organizationId)->where('phase_id', $phase['id'])
            ->whereNull('deleted_at')->orderByDesc('created_at')->get()
            ->map(static fn (object $row): array => (array) $row)->all();
        $phase['professionals'] = DB::table('project_phase_professional_links')
            ->where('organization_id', $organizationId)->where('phase_id', $phase['id'])
            ->whereNull('deleted_at')->orderBy('professional_role')->get()
            ->map(static fn (object $row): array => (array) $row)->all();
        return $phase;
    }
}

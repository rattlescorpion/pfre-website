<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;

final class TeamMemberRepository extends TenantScopedReadRepository
{
    protected string $table = 'pfre_team_members';

    /**
     * Return only ordinary directory fields. Account credentials and identity
     * documents belong to separate, explicitly authorized subsystems.
     */
    protected function query(): Builder
    {
        return parent::query()->select([
            'id',
            'employee_code',
            'full_name',
            'email',
            'phone',
            'job_title',
            'department',
            'role_key',
            'status',
            'created_at',
            'updated_at',
        ]);
    }

    /** @return Collection<int, object> */
    public function activeSalesAgents(int $limit = 100): Collection
    {
        $this->assertLimit($limit);

        return $this->query()
            ->where('department', 'sales')
            ->where('status', 'active')
            ->orderBy('full_name')
            ->limit($limit)
            ->get();
    }
}

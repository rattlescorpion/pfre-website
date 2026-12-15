<?php

declare(strict_types=1);

namespace App\Services\Hrms;

use App\Repositories\Neon\TeamMemberRepository;
use Illuminate\Support\Collection;

/**
 * Read-only HRMS directory facade over the canonical, tenant-scoped team
 * member table. Employment profile and login-account administration remain
 * separate workflows.
 */
final class EmployeeService
{
    public function __construct(private TeamMemberRepository $teamMembers)
    {
    }

    /** @return Collection<int, object> */
    public function getAll(): Collection
    {
        return $this->teamMembers->list(200);
    }

    /** @return Collection<int, object> */
    public function getActiveSalesAgents(): Collection
    {
        return $this->teamMembers->activeSalesAgents(200);
    }
}

<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

final class ProjectFloorRepository extends TenantScopedReadRepository
{
    protected string $table = 'project_floors';
}

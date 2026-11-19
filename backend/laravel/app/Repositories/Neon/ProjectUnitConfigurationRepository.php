<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

final class ProjectUnitConfigurationRepository extends TenantScopedReadRepository
{
    protected string $table = 'project_unit_configurations';
}

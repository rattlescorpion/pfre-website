<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

final class PropertyRepository extends TenantScopedReadRepository
{
    protected string $table = 'properties';
    protected ?string $softDeleteColumn = 'is_deleted';
    protected mixed $activeValue = false;
}

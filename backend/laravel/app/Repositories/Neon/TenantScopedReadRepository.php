<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use App\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

abstract class TenantScopedReadRepository
{
    protected string $table;
    protected string $keyColumn = 'id';
    protected ?string $softDeleteColumn = null;
    protected mixed $activeValue = null;

    public function __construct(protected TenantContext $tenant)
    {
    }

    protected function query(): Builder
    {
        $query = DB::table($this->table)
            ->where('organization_id', $this->tenant->organizationId());

        if ($this->softDeleteColumn !== null) {
            if ($this->activeValue === null) {
                $query->whereNull($this->softDeleteColumn);
            } else {
                $query->where($this->softDeleteColumn, $this->activeValue);
            }
        }

        return $query;
    }

    /** @return Collection<int, object> */
    public function list(int $limit = 50): Collection
    {
        $this->assertLimit($limit);

        return $this->query()
            ->orderByDesc('created_at')
            ->limit($limit)
            ->get();
    }

    public function find(string|int $id): ?array
    {
        $row = $this->query()
            ->where($this->keyColumn, $id)
            ->first();

        return $row === null ? null : (array) $row;
    }

    /** @return Collection<int, object> */
    protected function listByParent(string $parentColumn, string|int $parentId, int $limit = 100): Collection
    {
        $this->assertLimit($limit);

        return $this->query()
            ->where($parentColumn, $parentId)
            ->orderByDesc('created_at')
            ->limit($limit)
            ->get();
    }

    protected function assertLimit(int $limit): void
    {
        if ($limit < 1 || $limit > 200) {
            throw new InvalidArgumentException('The result limit must be between 1 and 200.');
        }
    }
}

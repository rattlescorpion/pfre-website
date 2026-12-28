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
            ->where($this->table.'.organization_id', $this->tenant->organizationId());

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
            ->orderByDesc($this->table.'.created_at')
            ->limit($limit)
            ->get();
    }

    /**
     * Return a tenant-scoped, stable paginator for workspace list screens.
     * Existing callers can keep using list($limit); API controllers opt into
     * pagination only when page/per_page is supplied.
     */
    public function paginateList(int $perPage = 25, ?int $page = null)
    {
        if ($perPage < 1 || $perPage > 100) {
            throw new InvalidArgumentException('The page size must be between 1 and 100.');
        }

        return $this->query()
            ->orderByDesc($this->table.'.created_at')
            ->orderBy($this->table.'.'.$this->keyColumn)
            ->paginate($perPage, ['*'], 'page', $page)
            ->withQueryString();
    }

    public function find(string|int $id): ?array
    {
        $row = $this->query()
            ->where($this->table.'.'.$this->keyColumn, $id)
            ->first();

        return $row === null ? null : (array) $row;
    }

    /** @return Collection<int, object> */
    protected function listByParent(string $parentColumn, string|int $parentId, int $limit = 100): Collection
    {
        $this->assertLimit($limit);

        return $this->query()
            ->where(str_contains($parentColumn, '.') ? $parentColumn : $this->table.'.'.$parentColumn, $parentId)
            ->orderByDesc($this->table.'.created_at')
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

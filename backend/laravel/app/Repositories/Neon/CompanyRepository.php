<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class CompanyRepository extends TenantScopedReadRepository
{
    protected string $table = 'companies';
    protected ?string $softDeleteColumn = 'deleted_at';

    private const COMPANY_FIELDS = [
        'id', 'legal_name', 'trade_name', 'short_name', 'entity_type',
        'business_status', 'incorporation_date', 'jurisdiction', 'website',
        'industry_code', 'business_description', 'registered_address',
        'former_names', 'created_at', 'updated_at',
    ];

    protected function query(): Builder
    {
        return parent::query()->select(self::COMPANY_FIELDS);
    }

    /**
     * @return array{data: array<int, array<string, mixed>>, meta: array<string, int>}
     */
    public function paginateCompanies(
        int $page = 1,
        int $perPage = 25,
        ?string $search = null,
        ?string $entityType = null,
        ?string $businessStatus = null
    ): array {
        if ($page < 1 || $perPage < 1 || $perPage > 100) {
            throw new InvalidArgumentException('Invalid company pagination values.');
        }

        $query = $this->query();

        if ($search !== null && trim($search) !== '') {
            $term = '%' . mb_strtolower(trim($search)) . '%';
            $query->where(function (Builder $builder) use ($term): void {
                $builder->whereRaw('LOWER(legal_name) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(COALESCE(trade_name, \'\')) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(COALESCE(short_name, \'\')) LIKE ?', [$term]);
            });
        }

        if ($entityType !== null && $entityType !== '') {
            $query->where('entity_type', $entityType);
        }

        if ($businessStatus !== null && $businessStatus !== '') {
            $query->where('business_status', $businessStatus);
        }

        $total = (clone $query)->count();
        $rows = $query->orderBy('legal_name')
            ->orderByDesc('created_at')
            ->offset(($page - 1) * $perPage)
            ->limit($perPage)
            ->get()
            ->map(static fn (object $row): array => (array) $row)
            ->all();

        return [
            'data' => $rows,
            'meta' => [
                'current_page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'last_page' => max(1, (int) ceil($total / $perPage)),
            ],
        ];
    }

    /**
     * Company detail and tenant-scoped relationship summaries.
     * Registration numbers are masked; endpoint ciphertext is never selected.
     *
     * @return array<string, mixed>|null
     */
    public function detail(string $companyId): ?array
    {
        $company = $this->query()->where('id', $companyId)->first();
        if ($company === null) {
            return null;
        }

        $organizationId = $this->tenant->organizationId();

        $registrations = DB::table('company_registrations')
            ->where('organization_id', $organizationId)
            ->where('company_id', $companyId)
            ->whereNull('deleted_at')
            ->orderBy('registration_type')
            ->get([
                'id', 'registration_type', 'jurisdiction', 'state_code',
                'issued_on', 'expires_on', 'status', 'verified_at',
                'verification_source', 'created_at', 'updated_at',
            ])
            ->map(function (object $registration) use ($organizationId, $companyId): array {
                $number = DB::table('company_registrations')
                    ->where('organization_id', $organizationId)
                    ->where('company_id', $companyId)
                    ->where('id', $registration->id)
                    ->value('registration_number');

                return [
                    'id' => $registration->id,
                    'registration_type' => $registration->registration_type,
                    'registration_number_masked' => $this->maskIdentifier((string) $number),
                    'jurisdiction' => $registration->jurisdiction,
                    'state_code' => $registration->state_code,
                    'issued_on' => $registration->issued_on,
                    'expires_on' => $registration->expires_on,
                    'status' => $registration->status,
                    'verified_at' => $registration->verified_at,
                    'verification_source' => $registration->verification_source,
                    'created_at' => $registration->created_at,
                    'updated_at' => $registration->updated_at,
                ];
            })->all();

        $branches = DB::table('company_branch_links as cbl')
            ->join('branches as b', function ($join): void {
                $join->on('b.id', '=', 'cbl.branch_id')
                    ->on('b.organization_id', '=', 'cbl.organization_id');
            })
            ->where('cbl.organization_id', $organizationId)
            ->where('cbl.company_id', $companyId)
            ->orderBy('b.name')
            ->get([
                'b.id', 'b.branch_code', 'b.name', 'b.branch_type',
                'b.status', 'b.address', 'cbl.branch_role',
                'cbl.valid_from', 'cbl.valid_to',
            ])->map(static fn (object $row): array => (array) $row)->all();

        $contacts = DB::table('contact_company_links')
            ->where('organization_id', $organizationId)
            ->where('company_id', $companyId)
            ->whereNull('deleted_at')
            ->orderBy('designation')
            ->get([
                'id', 'contact_id', 'relationship_type', 'designation',
                'department', 'ownership_percentage', 'valid_from',
                'valid_to', 'is_primary', 'verification_status',
            ])->map(static fn (object $row): array => (array) $row)->all();

        $projects = DB::table('project_company_links')
            ->where('organization_id', $organizationId)
            ->where('company_id', $companyId)
            ->whereNull('deleted_at')
            ->orderBy('relationship_type')
            ->get([
                'id', 'project_id', 'relationship_type',
                'is_primary_promoter', 'valid_from', 'valid_to',
                'verification_status',
            ])->map(static fn (object $row): array => (array) $row)->all();

        $communication = DB::table('company_endpoint_assignments as cea')
            ->join('communication_endpoints as ce', 'ce.id', '=', 'cea.endpoint_id')
            ->where('cea.organization_id', $organizationId)
            ->where('cea.company_id', $companyId)
            ->orderByDesc('cea.is_primary')
            ->get([
                'cea.id', 'cea.endpoint_type', 'cea.label', 'cea.is_primary',
                'cea.verified_at', 'cea.valid_from', 'cea.valid_to',
                'ce.masked_value',
            ])->map(static fn (object $row): array => (array) $row)->all();

        return [
            'company' => (array) $company,
            'registrations' => $registrations,
            'branches' => $branches,
            'contacts' => $contacts,
            'projects' => $projects,
            'communication' => $communication,
            'counts' => [
                'registrations' => count($registrations),
                'branches' => count($branches),
                'contacts' => count($contacts),
                'projects' => count($projects),
                'communication' => count($communication),
            ],
        ];
    }

    private function maskIdentifier(string $value): string
    {
        $value = trim($value);
        if ($value === '') {
            return '';
        }

        $length = mb_strlen($value);
        return str_repeat('*', max(4, $length - 4)) . mb_substr($value, -4);
    }
}

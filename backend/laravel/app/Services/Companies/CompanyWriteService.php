<?php

declare(strict_types=1);

namespace App\Services\Companies;

use App\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class CompanyWriteService
{
    private const ENTITY_TYPES = [
        'sole_proprietorship', 'partnership', 'llp', 'opc', 'private_limited',
        'public_limited', 'section_8', 'trust', 'society', 'cooperative',
        'huf', 'government', 'psu', 'ngo', 'association', 'other',
    ];

    private const BUSINESS_STATUSES = [
        'active', 'inactive', 'dissolved', 'under_liquidation', 'unknown',
    ];

    private const FIELDS = [
        'legal_name', 'trade_name', 'short_name', 'entity_type',
        'business_status', 'incorporation_date', 'jurisdiction', 'website',
        'industry_code', 'business_description', 'registered_address',
    ];

    /** @return array{company:?array,duplicates:array,created:bool} */
    public function create(TenantContext $tenant, array $data, bool $confirmDuplicate = false): array
    {
        $organizationId = $tenant->organizationId();
        $data = $this->normalize($data, true);
        $id = (string) Str::uuid();

        return DB::transaction(function () use ($organizationId, $data, $id, $confirmDuplicate): array {
            $this->lockLegalName($organizationId, $data['legal_name']);
            $duplicates = $this->duplicates($organizationId, $data['legal_name']);
            if ($duplicates !== [] && !$confirmDuplicate) {
                return ['company' => null, 'duplicates' => $duplicates, 'created' => false];
            }

            DB::table('companies')->insert($this->databaseValues($data) + [
                'id' => $id,
                'organization_id' => $organizationId,
                'business_status' => $data['business_status'] ?? 'active',
                'registered_address' => $data['registered_address'] ?? json_encode(new \stdClass(), JSON_THROW_ON_ERROR),
                'former_names' => json_encode([], JSON_THROW_ON_ERROR),
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            return ['company' => $this->find($organizationId, $id), 'duplicates' => [], 'created' => true];
        });
    }

    /** @return array{company:?array,duplicates:array,updated:bool}|null */
    public function update(TenantContext $tenant, string $companyId, array $data): ?array
    {
        if ($data === []) {
            throw ValidationException::withMessages(['company' => 'At least one editable field must be supplied.']);
        }

        $organizationId = $tenant->organizationId();
        $data = $this->normalize($data, false);

        return DB::transaction(function () use ($organizationId, $companyId, $data): ?array {
            $current = DB::table('companies')
                ->where('organization_id', $organizationId)
                ->where('id', $companyId)
                ->whereNull('deleted_at')
                ->lockForUpdate()
                ->first();

            if ($current === null) {
                return null;
            }

            if (isset($data['legal_name'])) {
                $this->lockLegalName($organizationId, $data['legal_name']);
                $duplicates = $this->duplicates($organizationId, $data['legal_name'], $companyId);
                if ($duplicates !== []) {
                    return ['company' => null, 'duplicates' => $duplicates, 'updated' => false];
                }
            }

            $changes = $this->databaseValues($data);
            if ($changes !== []) {
                $changes['updated_at'] = now();
                DB::table('companies')
                    ->where('organization_id', $organizationId)
                    ->where('id', $companyId)
                    ->whereNull('deleted_at')
                    ->update($changes);
            }

            return ['company' => $this->find($organizationId, $companyId), 'duplicates' => [], 'updated' => true];
        });
    }

    private function normalize(array $data, bool $creating): array
    {
        $data = array_intersect_key($data, array_flip(self::FIELDS));

        if ($creating && (!isset($data['legal_name']) || trim((string) $data['legal_name']) === '')) {
            throw ValidationException::withMessages(['legal_name' => 'A legal name is required.']);
        }

        if (isset($data['legal_name'])) {
            $data['legal_name'] = trim((string) $data['legal_name']);
        }

        if (isset($data['entity_type']) && !in_array($data['entity_type'], self::ENTITY_TYPES, true)) {
            throw ValidationException::withMessages(['entity_type' => 'Select a supported legal entity type.']);
        }

        if (isset($data['business_status']) && !in_array($data['business_status'], self::BUSINESS_STATUSES, true)) {
            throw ValidationException::withMessages(['business_status' => 'Select a supported business status.']);
        }

        foreach (['trade_name', 'short_name', 'jurisdiction', 'website', 'industry_code', 'business_description'] as $field) {
            if (array_key_exists($field, $data) && is_string($data[$field])) {
                $data[$field] = trim($data[$field]) === '' ? null : trim($data[$field]);
            }
        }

        return $data;
    }

    private function databaseValues(array $data): array
    {
        if (array_key_exists('registered_address', $data)) {
            $data['registered_address'] = json_encode($data['registered_address'] ?? new \stdClass(), JSON_THROW_ON_ERROR);
        }

        return $data;
    }

    private function lockLegalName(string $organizationId, string $legalName): void
    {
        if (DB::connection()->getDriverName() === 'pgsql') {
            DB::select('SELECT pg_advisory_xact_lock(hashtext(?))', [
                'omni-company:' . $organizationId . ':' . mb_strtolower(trim($legalName)),
            ]);
        }
    }

    private function duplicates(string $organizationId, string $legalName, ?string $excludeId = null): array
    {
        return DB::table('companies')
            ->where('organization_id', $organizationId)
            ->whereNull('deleted_at')
            ->whereRaw('LOWER(TRIM(legal_name)) = ?', [mb_strtolower(trim($legalName))])
            ->when($excludeId !== null, fn ($query) => $query->where('id', '<>', $excludeId))
            ->orderBy('legal_name')
            ->limit(10)
            ->get(['id', 'legal_name', 'trade_name', 'entity_type', 'business_status'])
            ->map(static fn (object $row): array => (array) $row)
            ->all();
    }

    private function find(string $organizationId, string $companyId): ?array
    {
        $row = DB::table('companies')
            ->where('organization_id', $organizationId)
            ->where('id', $companyId)
            ->whereNull('deleted_at')
            ->first(array_merge(self::FIELDS, ['id', 'created_at', 'updated_at']));

        return $row === null ? null : (array) $row;
    }
}

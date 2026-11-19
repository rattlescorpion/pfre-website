<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use App\Tenancy\TenantContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class PropertyContactLinkRepository
{
    private const MUTABLE_FIELDS = [
        'relationship_type',
        'ownership_percentage',
        'is_primary',
        'valid_from',
        'valid_to',
        'verification_status',
        'source_reference',
        'notes',
    ];

    public function __construct(private readonly TenantContext $tenant)
    {
    }

    /** @return Collection<int, object> */
    public function forProperty(string $propertyId, int $limit = 100): Collection
    {
        $this->assertLimit($limit);

        if (! $this->propertyExists($propertyId)) {
            return collect();
        }

        return $this->activeQuery()->where('property_id', $propertyId)->orderBy('id')->limit($limit)->get();
    }

    /** @return Collection<int, object> */
    public function forContact(string $contactId, int $limit = 100): Collection
    {
        $this->assertLimit($limit);

        if (! $this->contactExists($contactId)) {
            return collect();
        }

        return $this->activeQuery()->where('contact_id', $contactId)->orderBy('id')->limit($limit)->get();
    }

    /** @param array<string, mixed> $attributes */
    public function create(array $attributes): object
    {
        $propertyId = $attributes['property_id'] ?? null;
        $contactId = $attributes['contact_id'] ?? null;
        $relationshipType = $attributes['relationship_type'] ?? null;
        $percentage = $attributes['ownership_percentage'] ?? null;

        if (! is_string($propertyId) || $propertyId === '' ||
            ! is_string($contactId) || $contactId === '' ||
            ! is_string($relationshipType) || trim($relationshipType) === '' ||
            mb_strlen($relationshipType) > 64) {
            throw new InvalidArgumentException('Property, contact and a relationship type of 1–64 characters are required.');
        }

        $this->assertOwnershipPercentage($percentage);

        return DB::transaction(function () use ($attributes, $propertyId, $contactId, $relationshipType, $percentage): object {
            $this->lockProperty($propertyId);
            if (! $this->contactExists($contactId)) {
                throw new AuthorizationException('The selected property or contact is unavailable in this organization.');
            }
            $this->assertOwnershipTotal($propertyId, $percentage);

            $now = now();
            $id = DB::table('property_contact_links')->insertGetId([
                'organization_id' => $this->tenant->organizationId(),
                'property_id' => $propertyId,
                'contact_id' => $contactId,
                'relationship_type' => trim($relationshipType),
                'ownership_percentage' => $percentage,
                'is_primary' => (bool) ($attributes['is_primary'] ?? false),
                'valid_from' => $attributes['valid_from'] ?? null,
                'valid_to' => $attributes['valid_to'] ?? null,
                'verification_status' => $attributes['verification_status'] ?? 'unverified',
                'source_reference' => $attributes['source_reference'] ?? null,
                'notes' => $attributes['notes'] ?? null,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            return $this->findActive((int) $id);
        });
    }

    /** @param array<string, mixed> $attributes */
    public function update(int $id, array $attributes): object
    {
        $changes = array_intersect_key($attributes, array_flip(self::MUTABLE_FIELDS));
        if ($changes === []) {
            throw new InvalidArgumentException('At least one supported ownership-link field must be supplied.');
        }

        if (array_key_exists('ownership_percentage', $changes)) {
            $this->assertOwnershipPercentage($changes['ownership_percentage']);
        }

        if (array_key_exists('relationship_type', $changes)) {
            $type = $changes['relationship_type'];
            if (! is_string($type) || trim($type) === '' || mb_strlen($type) > 64) {
                throw new InvalidArgumentException('Relationship type must contain 1–64 characters.');
            }
            $changes['relationship_type'] = trim($type);
        }

        return DB::transaction(function () use ($id, $changes): object {
            $current = $this->activeQuery()->where('id', $id)->lockForUpdate()->first();
            if ($current === null) {
                throw (new ModelNotFoundException())->setModel('PropertyContactLink', [$id]);
            }

            if (array_key_exists('ownership_percentage', $changes)) {
                $this->lockProperty((string) $current->property_id);
                $this->assertOwnershipTotal(
                    (string) $current->property_id,
                    $changes['ownership_percentage'],
                    $id
                );
            }

            $updated = $this->activeQuery()
                ->where('id', $id)
                ->update(array_merge($changes, ['updated_at' => now()]));

            if ($updated !== 1) {
                throw (new ModelNotFoundException())->setModel('PropertyContactLink', [$id]);
            }

            return $this->findActive($id);
        });
    }

    public function softDelete(int $id): void
    {
        $deleted = $this->activeQuery()
            ->where('id', $id)
            ->update(['deleted_at' => now(), 'updated_at' => now()]);

        if ($deleted !== 1) {
            throw (new ModelNotFoundException())->setModel('PropertyContactLink', [$id]);
        }
    }

    private function findActive(int $id): object
    {
        $row = $this->activeQuery()->where('id', $id)->first();
        if ($row === null) {
            throw (new ModelNotFoundException())->setModel('PropertyContactLink', [$id]);
        }

        return $row;
    }

    private function activeQuery(): Builder
    {
        return DB::table('property_contact_links')
            ->where('organization_id', $this->tenant->organizationId())
            ->whereNull('deleted_at');
    }

    private function propertyExists(string $propertyId): bool
    {
        return DB::table('properties')
            ->where('organization_id', $this->tenant->organizationId())
            ->where('id', $propertyId)
            ->where('is_deleted', false)
            ->exists();
    }

    private function contactExists(string $contactId): bool
    {
        return DB::table('contacts')
            ->where('organization_id', $this->tenant->organizationId())
            ->where('id', $contactId)
            ->exists();
    }

    private function lockProperty(string $propertyId): void
    {
        $property = DB::table('properties')
            ->where('organization_id', $this->tenant->organizationId())
            ->where('id', $propertyId)
            ->where('is_deleted', false)
            ->lockForUpdate()
            ->first();

        if ($property === null) {
            throw new AuthorizationException('The selected property or contact is unavailable in this organization.');
        }
    }

    private function assertOwnershipTotal(string $propertyId, mixed $newPercentage, ?int $excludeLinkId = null): void
    {
        if ($newPercentage === null) {
            return;
        }

        $query = $this->activeQuery()->where('property_id', $propertyId);
        if ($excludeLinkId !== null) {
            $query->where('id', '<>', $excludeLinkId);
        }

        $existingTotal = (float) $query->sum('ownership_percentage');
        if ($existingTotal + (float) $newPercentage > 100.0000) {
            throw new InvalidArgumentException('Combined active ownership percentages for a property cannot exceed 100%.');
        }
    }

    private function assertOwnershipPercentage(mixed $percentage): void
    {
        if ($percentage === null) {
            return;
        }

        if (! is_numeric($percentage) || ! is_finite((float) $percentage) ||
            (float) $percentage < 0 || (float) $percentage > 100) {
            throw new InvalidArgumentException('Ownership percentage must be a number between 0 and 100.');
        }
    }

    private function assertLimit(int $limit): void
    {
        if ($limit < 1 || $limit > 200) {
            throw new InvalidArgumentException('The result limit must be between 1 and 200.');
        }
    }
}

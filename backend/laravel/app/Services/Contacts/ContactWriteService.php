<?php

declare(strict_types=1);

namespace App\Services\Contacts;

use App\Repositories\Neon\ContactRepository;
use App\Services\Shared\CacheService;
use App\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class ContactWriteService
{
    public function __construct(
        private ContactRepository $contacts,
        private CacheService $cache
    )
    {
    }

    /**
     * A duplicate match is a warning, never an automatic merge. Callers must
     * explicitly confirm a new record when an exact phone/email match exists.
     *
     * @return array{contact: ?array, duplicates: array, created: bool}
     */
    public function create(
        TenantContext $tenant,
        array $data,
        ?string $actorId = null,
        bool $confirmDuplicate = false
    ): array {
        $organizationId = $tenant->organizationId();
        $duplicates = $this->potentialDuplicates($organizationId, $data);

        if ($duplicates !== [] && !$confirmDuplicate) {
            return ['contact' => null, 'duplicates' => $duplicates, 'created' => false];
        }

        $id = (string) Str::uuid();

        $result = DB::transaction(function () use ($organizationId, $data, $actorId, $id): array {
            $this->assertAssignedTeamMember($organizationId, $data['assigned_team_member_id'] ?? null);

            $firstName = trim((string) $data['first_name']);
            $middleName = isset($data['middle_name']) ? trim((string) $data['middle_name']) : null;
            $lastName = isset($data['last_name']) ? trim((string) $data['last_name']) : null;
            $displayName = trim((string) ($data['display_name'] ?? implode(' ', array_filter([$firstName, $middleName, $lastName], static fn ($part): bool => $part !== null && $part !== ''))));

            DB::table('contacts')->insert([
                'id' => $id,
                'organization_id' => $organizationId,
                'prefix' => $data['prefix'] ?? null,
                'first_name' => $firstName,
                'middle_name' => $middleName,
                'last_name' => $lastName,
                'display_name' => $displayName !== '' ? $displayName : $firstName,
                'nickname' => $data['nickname'] ?? null,
                'company' => $data['company'] ?? null,
                'primary_phone' => trim((string) ($data['primary_phone'] ?? '')),
                'wa_phone' => $this->nullableTrim($data['wa_phone'] ?? null),
                'email' => $this->nullableTrim($data['email'] ?? null),
                'birthday' => $data['birthday'] ?? null,
                'anniversary' => $data['anniversary'] ?? null,
                'contact_type' => $data['contact_type'] ?? 'Buyer',
                'budget_range' => $data['budget_range'] ?? null,
                'address' => $data['address'] ?? null,
                'city' => $data['city'] ?? 'Mumbai',
                'notes' => $data['notes'] ?? null,
                'vip_starred' => (bool) ($data['vip_starred'] ?? false),
                'life_status' => $data['life_status'] ?? 'unknown',
                'death_date' => $data['death_date'] ?? null,
                'assigned_team_member_id' => $data['assigned_team_member_id'] ?? null,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $this->syncNameParts($organizationId, $id, [
                'first' => $firstName,
                'middle' => (string) ($middleName ?? ''),
                'last' => (string) ($lastName ?? ''),
            ]);
            $this->syncPrimaryPhone($organizationId, $id, (string) ($data['primary_phone'] ?? ''));
            $this->syncWhatsappPhone($organizationId, $id, $data['wa_phone'] ?? null);
            $this->syncPrimaryEmail($organizationId, $id, $data['email'] ?? null);
            $this->recordTimeline($organizationId, $id, 'contact_created', 'Contact created', $actorId);

            return [
                'contact' => $this->contacts->find($id),
                'duplicates' => [],
                'created' => true,
            ];
        });

        DB::afterCommit(fn () => $this->cache->invalidateTenantGroup($organizationId, 'contacts'));

        return $result;
    }

    public function update(
        TenantContext $tenant,
        string $contactId,
        array $data,
        ?string $actorId = null
    ): ?array {
        if ($data === []) {
            return null;
        }

        $organizationId = $tenant->organizationId();

        $result = DB::transaction(function () use ($organizationId, $contactId, $data, $actorId): ?array {
            $query = DB::table('contacts')
                ->where('organization_id', $organizationId)
                ->where('id', $contactId)
                ->whereNull('deleted_at');
            $current = $query->lockForUpdate()->first();

            if ($current === null) {
                return null;
            }

            if (array_key_exists('assigned_team_member_id', $data)) {
                $this->assertAssignedTeamMember($organizationId, $data['assigned_team_member_id']);
            }

            $changes = $data;
            unset($changes['confirm_duplicate']);
            foreach (['first_name', 'middle_name', 'last_name', 'display_name', 'primary_phone', 'wa_phone', 'email'] as $field) {
                if (isset($changes[$field]) && is_string($changes[$field])) {
                    $changes[$field] = trim($changes[$field]);
                }
            }
            if (array_key_exists('primary_phone', $changes)) {
                $changes['primary_phone'] = trim((string) ($changes['primary_phone'] ?? ''));
            }

            if (array_key_exists('first_name', $changes) || array_key_exists('middle_name', $changes) || array_key_exists('last_name', $changes) || (array_key_exists('display_name', $changes) && trim((string) $changes['display_name']) === '')) {
                $first = array_key_exists('first_name', $changes) ? $changes['first_name'] : $current->first_name;
                $middle = array_key_exists('middle_name', $changes) ? $changes['middle_name'] : ($current->middle_name ?? null);
                $last = array_key_exists('last_name', $changes) ? $changes['last_name'] : $current->last_name;
                if (!array_key_exists('display_name', $changes) || trim((string) ($changes['display_name'] ?? '')) === '') {
                    $changes['display_name'] = trim(implode(' ', array_filter([$first, $middle, $last], static fn ($part): bool => $part !== null && trim((string) $part) !== '')));
                }
            }

            if (isset($changes['life_status']) && $changes['life_status'] === 'alive' && !array_key_exists('death_date', $changes)) {
                $changes['death_date'] = null;
            }

            $changes['updated_at'] = now();
            $query->update($changes);

            if (array_key_exists('first_name', $data) || array_key_exists('middle_name', $data) || array_key_exists('last_name', $data)) {
                $this->syncNameParts($organizationId, $contactId, [
                    'first' => (string) (array_key_exists('first_name', $changes) ? $changes['first_name'] : $current->first_name),
                    'middle' => (string) (array_key_exists('middle_name', $changes) ? ($changes['middle_name'] ?? '') : ($current->middle_name ?? '')),
                    'last' => (string) (array_key_exists('last_name', $changes) ? ($changes['last_name'] ?? '') : ($current->last_name ?? '')),
                ]);
            }

            if (array_key_exists('primary_phone', $data)) {
                $this->syncPrimaryPhone($organizationId, $contactId, (string) $data['primary_phone']);
            }
            if (array_key_exists('wa_phone', $data)) {
                $this->syncWhatsappPhone($organizationId, $contactId, $data['wa_phone']);
            }
            if (array_key_exists('email', $data)) {
                $this->syncPrimaryEmail($organizationId, $contactId, $data['email']);
            }

            $this->recordTimeline($organizationId, $contactId, 'contact_updated', 'Contact details updated', $actorId);

            return $this->contacts->find($contactId);
        });

        if ($result !== null) {
            DB::afterCommit(fn () => $this->cache->invalidateTenantGroup($organizationId, 'contacts'));
        }

        return $result;
    }

    public function archive(
        TenantContext $tenant,
        string $contactId,
        string $reason,
        ?string $actorId = null
    ): bool {
        $organizationId = $tenant->organizationId();

        $archived = DB::transaction(function () use ($organizationId, $contactId, $reason, $actorId): bool {
            $query = DB::table('contacts')
                ->where('organization_id', $organizationId)
                ->where('id', $contactId)
                ->whereNull('deleted_at');

            if (!$query->lockForUpdate()->exists()) {
                return false;
            }

            $query->update([
                'deleted_at' => now(),
                'deletion_reason' => $reason,
                'updated_at' => now(),
            ]);

            $this->recordTimeline($organizationId, $contactId, 'contact_archived', 'Contact archived', $actorId);

            return true;
        });

        if ($archived) {
            DB::afterCommit(fn () => $this->cache->invalidateTenantGroup($organizationId, 'contacts'));
        }

        return $archived;
    }

    private function potentialDuplicates(string $organizationId, array $data): array
    {
        $phone = trim((string) ($data['primary_phone'] ?? ''));
        $email = strtolower(trim((string) ($data['email'] ?? '')));

        if ($phone === '' && $email === '') {
            return [];
        }

        return DB::table('contacts')
            ->select(['id', 'display_name', 'primary_phone', 'email', 'contact_type', 'life_status'])
            ->where('organization_id', $organizationId)
            ->whereNull('deleted_at')
            ->where(function ($matches) use ($organizationId, $phone, $email): void {
                if ($phone !== '') {
                    $matches->where(function ($phoneMatch) use ($organizationId, $phone): void {
                        $phoneMatch
                            ->where('primary_phone', $phone)
                            ->orWhere('wa_phone', $phone)
                            ->orWhereExists(function ($normalized) use ($organizationId, $phone): void {
                                $normalized->selectRaw('1')
                                    ->from('contact_phone_numbers as cpn')
                                    ->whereColumn('cpn.contact_id', 'contacts.id')
                                    ->where('cpn.organization_id', $organizationId)
                                    ->where('cpn.phone_number', $phone);
                            });
                    });
                }

                if ($email !== '') {
                    $method = $phone !== '' ? 'orWhere' : 'where';
                    $matches->{$method}(function ($emailMatch) use ($organizationId, $email): void {
                        $emailMatch
                            ->whereRaw('LOWER(email) = ?', [$email])
                            ->orWhereExists(function ($normalized) use ($organizationId, $email): void {
                                $normalized->selectRaw('1')
                                    ->from('contact_email_addresses as cea')
                                    ->whereColumn('cea.contact_id', 'contacts.id')
                                    ->where('cea.organization_id', $organizationId)
                                    ->whereRaw('LOWER(cea.email_address) = ?', [$email]);
                            });
                    });
                }
            })
            ->orderBy('display_name')
            ->limit(10)
            ->get()
            ->map(static fn ($row): array => (array) $row)
            ->all();
    }

    private function assertAssignedTeamMember(string $organizationId, mixed $teamMemberId): void
    {
        if ($teamMemberId === null || $teamMemberId === '') {
            return;
        }

        $exists = DB::table('pfre_team_members')
            ->where('organization_id', $organizationId)
            ->where('id', $teamMemberId)
            ->exists();

        if (!$exists) {
            throw ValidationException::withMessages(['assigned_team_member_id' => 'Select a team member belonging to your organization.']);
        }
    }

    private function syncPrimaryPhone(string $organizationId, string $contactId, string $phone): void
    {
        $phone = trim($phone);
        DB::table('contact_phone_numbers')
            ->where('organization_id', $organizationId)
            ->where('contact_id', $contactId)
            ->where('is_primary', true)
            ->update(['is_primary' => false]);

        if ($phone === '') {
            return;
        }

        $existing = DB::table('contact_phone_numbers')
            ->where('organization_id', $organizationId)
            ->where('contact_id', $contactId)
            ->where('phone_number', $phone)
            ->first();

        if ($existing !== null) {
            DB::table('contact_phone_numbers')->where('organization_id', $organizationId)->where('contact_id', $contactId)->where('id', $existing->id)->update(['is_primary' => true]);
            return;
        }

        DB::table('contact_phone_numbers')->insert([
            'contact_id' => $contactId,
            'organization_id' => $organizationId,
            'phone_number' => $phone,
            'phone_e164' => preg_match('/^\+[1-9][0-9]{7,14}$/', $phone) ? $phone : null,
            'phone_type' => 'mobile',
            'is_primary' => true,
            'is_whatsapp' => false,
            'created_at' => now(),
        ]);
    }

    private function syncWhatsappPhone(string $organizationId, string $contactId, mixed $phone): void
    {
        $phone = $this->nullableTrim($phone);
        DB::table('contact_phone_numbers')
            ->where('organization_id', $organizationId)
            ->where('contact_id', $contactId)
            ->where('is_whatsapp', true)
            ->update(['is_whatsapp' => false]);

        if ($phone === null) {
            return;
        }

        $existing = DB::table('contact_phone_numbers')
            ->where('organization_id', $organizationId)
            ->where('contact_id', $contactId)
            ->where('phone_number', $phone)
            ->first();

        if ($existing !== null) {
            DB::table('contact_phone_numbers')->where('organization_id', $organizationId)->where('contact_id', $contactId)->where('id', $existing->id)->update(['is_whatsapp' => true]);
            return;
        }

        DB::table('contact_phone_numbers')->insert([
            'contact_id' => $contactId,
            'organization_id' => $organizationId,
            'phone_number' => $phone,
            'phone_e164' => preg_match('/^\+[1-9][0-9]{7,14}$/', $phone) ? $phone : null,
            'phone_type' => 'mobile',
            'is_primary' => false,
            'is_whatsapp' => true,
            'created_at' => now(),
        ]);
    }

    private function syncPrimaryEmail(string $organizationId, string $contactId, mixed $email): void
    {
        $email = $this->nullableTrim($email);
        DB::table('contact_email_addresses')
            ->where('organization_id', $organizationId)
            ->where('contact_id', $contactId)
            ->where('is_primary', true)
            ->update(['is_primary' => false]);

        if ($email === null) {
            return;
        }

        $existing = DB::table('contact_email_addresses')
            ->where('organization_id', $organizationId)
            ->where('contact_id', $contactId)
            ->whereRaw('LOWER(email_address) = ?', [strtolower($email)])
            ->first();

        if ($existing !== null) {
            DB::table('contact_email_addresses')->where('organization_id', $organizationId)->where('contact_id', $contactId)->where('id', $existing->id)->update(['is_primary' => true]);
            return;
        }

        DB::table('contact_email_addresses')->insert([
            'contact_id' => $contactId,
            'organization_id' => $organizationId,
            'email_address' => $email,
            'email_type' => 'personal',
            'is_primary' => true,
            'created_at' => now(),
        ]);
    }

    private function recordTimeline(
        string $organizationId,
        string $contactId,
        string $eventType,
        string $title,
        ?string $actorId
    ): void {
        DB::table('contact_timeline_events')->insert([
            'organization_id' => $organizationId,
            'contact_id' => $contactId,
            'event_type' => $eventType,
            'title' => $title,
            'visibility' => 'internal',
            'created_by' => $actorId !== null && Str::isUuid($actorId) ? $actorId : null,
            'occurred_at' => now(),
            'created_at' => now(),
        ]);
    }

    /**
     * Maintain the canonical token dictionary and the contact's ordered name parts.
     * Tokens are matched exactly within the organization; spelling is never normalized
     * or fuzzy-merged. Repeated tokens remain separate positional associations.
     *
     * @param array{first: string, middle: string, last: string} $parts
     */
    private function syncNameParts(string $organizationId, string $contactId, array $parts): void
    {
        DB::table('contact_name_parts')
            ->where('organization_id', $organizationId)
            ->where('contact_id', $contactId)
            ->delete();

        foreach ($parts as $partType => $value) {
            $tokens = preg_split('/\s+/u', trim($value), -1, PREG_SPLIT_NO_EMPTY) ?: [];

            foreach ($tokens as $index => $token) {
                DB::table('names')->insertOrIgnore([
                    'organization_id' => $organizationId,
                    'name' => $token,
                    'created_at' => now(),
                ]);

                $nameId = DB::table('names')
                    ->where('organization_id', $organizationId)
                    ->where('name', $token)
                    ->value('id');

                if ($nameId === null) {
                    throw new \RuntimeException('Unable to resolve a contact name dictionary token.');
                }

                DB::table('contact_name_parts')->insert([
                    'organization_id' => $organizationId,
                    'contact_id' => $contactId,
                    'name_id' => $nameId,
                    'part_type' => $partType,
                    'position' => $index + 1,
                    'created_at' => now(),
                ]);
            }
        }
    }

    private function nullableTrim(mixed $value): ?string
    {
        $value = trim((string) ($value ?? ''));
        return $value === '' ? null : $value;
    }
}

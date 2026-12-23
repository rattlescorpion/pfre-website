<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // The standalone Laravel migration-validation job starts without the
        // legacy Omni core schema. The production/Preview baseline provisions
        // organizations and contacts before this migration is applied.
        if (!Schema::hasTable('organizations') || !Schema::hasTable('contacts')) {
            return;
        }

        if (!Schema::hasColumn('contacts', 'middle_name')) {
            Schema::table('contacts', function (Blueprint $table): void {
                $table->string('middle_name', 180)->nullable();
            });
        }

        if (!Schema::hasTable('names')) {
            Schema::create('names', function (Blueprint $table): void {
                $table->bigIncrements('id');
                $table->uuid('organization_id');
                $table->string('name', 180);
                $table->timestampTz('created_at')->useCurrent();
                $table->unique(['organization_id', 'name'], 'names_org_name_uq');
                $table->unique(['organization_id', 'id'], 'names_org_id_uq');
                $table->index(['organization_id', 'name'], 'names_org_lookup_idx');
                $table->foreign('organization_id', 'names_organization_fk')
                    ->references('id')->on('organizations')->restrictOnDelete();
            });
        }

        if (!Schema::hasTable('contact_name_parts')) {
            Schema::create('contact_name_parts', function (Blueprint $table): void {
                $table->bigIncrements('id');
                $table->uuid('organization_id');
                $table->string('contact_id', 255);
                $table->unsignedBigInteger('name_id');
                $table->string('part_type', 16);
                $table->unsignedInteger('position');
                $table->timestampTz('created_at')->useCurrent();
                $table->unique(
                    ['organization_id', 'contact_id', 'part_type', 'position'],
                    'contact_name_parts_position_uq'
                );
                $table->index(
                    ['organization_id', 'contact_id', 'part_type'],
                    'contact_name_parts_contact_idx'
                );
                $table->index(['organization_id', 'name_id'], 'contact_name_parts_name_idx');
                $table->foreign(['organization_id', 'contact_id'], 'contact_name_parts_contact_fk')
                    ->references(['organization_id', 'id'])->on('contacts')->cascadeOnDelete();
                $table->foreign(['organization_id', 'name_id'], 'contact_name_parts_name_fk')
                    ->references(['organization_id', 'id'])->on('names')->restrictOnDelete();
            });

            DB::statement("ALTER TABLE contact_name_parts ADD CONSTRAINT contact_name_parts_type_position_ck CHECK (part_type IN ('first', 'middle', 'last') AND position > 0)");
        }

        // Preserve all existing tenant dictionary suggestions by tokenizing
        // their compound values. The legacy table itself remains untouched.
        if (Schema::hasTable('contact_name_dictionary')) {
            DB::table('contact_name_dictionary')
                ->select(['organization_id', 'first_middle_name', 'last_name'])
                ->orderBy('id')
                ->chunk(200, function ($rows): void {
                    foreach ($rows as $row) {
                        $this->writeDictionaryTokens((string) $row->organization_id, (string) ($row->first_middle_name ?? ''));
                        $this->writeDictionaryTokens((string) $row->organization_id, (string) ($row->last_name ?? ''));
                    }
                });
        }

        // Backfill ordered associations from the authoritative structured contact fields.
        DB::table('contacts')
            ->select(['id', 'organization_id', 'first_name', 'middle_name', 'last_name'])
            ->orderBy('id')
            ->chunk(200, function ($contacts): void {
                foreach ($contacts as $contact) {
                    $this->writeParts(
                        (string) $contact->organization_id,
                        (string) $contact->id,
                        [
                            'first' => (string) ($contact->first_name ?? ''),
                            'middle' => (string) ($contact->middle_name ?? ''),
                            'last' => (string) ($contact->last_name ?? ''),
                        ]
                    );
                }
            });
    }

    private function writeDictionaryTokens(string $organizationId, string $value): void
    {
        $tokens = preg_split('/\\s+/u', trim($value), -1, PREG_SPLIT_NO_EMPTY) ?: [];

        foreach ($tokens as $token) {
            DB::table('names')->insertOrIgnore([
                'organization_id' => $organizationId,
                'name' => $token,
                'created_at' => now(),
            ]);
        }
    }

    private function writeParts(string $organizationId, string $contactId, array $fields): void
    {
        foreach ($fields as $partType => $value) {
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
                    throw new RuntimeException('Unable to resolve a contact name dictionary token.');
                }

                DB::table('contact_name_parts')->insertOrIgnore([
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

    public function down(): void
    {
        // Forward-only: preserve dictionary and name history on rollback.
    }
};

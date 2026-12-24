<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Repositories\Neon\PropertyContactLinkRepository;
use App\Tenancy\TenantContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use InvalidArgumentException;
use Tests\TestCase;

final class PropertyContactLinkRepositoryTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();

        foreach (['property_contact_links', 'properties', 'contacts', 'projects', 'project_buildings', 'project_floors', 'project_unit_configurations'] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::create('properties', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->boolean('is_deleted')->default(false);
            $table->string('project_id')->nullable();
            $table->unsignedBigInteger('building_id')->nullable();
            $table->unsignedBigInteger('floor_id')->nullable();
            $table->unsignedBigInteger('unit_configuration_id')->nullable();
            $table->string('floor')->nullable();
            $table->string('flat_number')->nullable();
            $table->text('address')->nullable();
            $table->string('locality')->nullable();
            $table->decimal('carpet_area', 12, 2)->nullable();
            $table->decimal('built_up_area', 12, 2)->nullable();
            $table->string('area_type')->nullable();
            $table->string('rera_id')->nullable();
        });
        Schema::create('contacts', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('display_name')->nullable();
            $table->string('primary_phone')->nullable();
            $table->string('email')->nullable();
            $table->timestampTz('deleted_at')->nullable();
        });
        Schema::create('projects', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('name')->nullable();
            $table->string('society_name')->nullable();
            $table->string('project_rera_id')->nullable();
        });
        Schema::create('project_buildings', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('building_name')->nullable();
            $table->string('building_code')->nullable();
            $table->string('rera_registration_no')->nullable();
        });
        Schema::create('project_floors', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('floor_label')->nullable();
            $table->integer('floor_number')->nullable();
        });
        Schema::create('project_unit_configurations', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('configuration_name')->nullable();
            $table->string('area_unit')->nullable();
        });
        Schema::create('property_contact_links', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('property_id');
            $table->string('contact_id');
            $table->string('relationship_type', 64);
            $table->decimal('ownership_percentage', 7, 4)->nullable();
            $table->boolean('is_primary')->default(false);
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable();
            $table->string('verification_status', 40)->default('unverified');
            $table->string('source_reference', 255)->nullable();
            $table->text('notes')->nullable();
            $table->timestampTz('created_at');
            $table->timestampTz('updated_at');
            $table->timestampTz('deleted_at')->nullable();
        });

        DB::table('properties')->insert([
            ['id' => 'property-a', 'organization_id' => self::ORG_A, 'is_deleted' => false],
            ['id' => 'property-b', 'organization_id' => self::ORG_B, 'is_deleted' => false],
            ['id' => 'property-deleted', 'organization_id' => self::ORG_A, 'is_deleted' => true],
        ]);
        DB::table('contacts')->insert([
            ['id' => 'contact-a', 'organization_id' => self::ORG_A],
            ['id' => 'contact-b', 'organization_id' => self::ORG_B],
        ]);
    }

    public function test_creates_and_lists_links_in_both_directions_within_tenant(): void
    {
        $repository = new PropertyContactLinkRepository($this->tenant(self::ORG_A));
        $created = $repository->create([
            'property_id' => 'property-a',
            'contact_id' => 'contact-a',
            'relationship_type' => 'owner',
            'ownership_percentage' => 50,
            'is_primary' => true,
        ]);

        $this->assertSame('owner', $created->relationship_type);
        $this->assertSame('property-a', $created->property_id);
        $this->assertSame('contact-a', $created->contact_id);
        $this->assertCount(1, $repository->forProperty('property-a'));
        $this->assertCount(1, $repository->forContact('contact-a'));
        $this->assertCount(0, $repository->forProperty('property-b'));
        $this->assertCount(0, $repository->forContact('contact-b'));
    }

    public function test_rejects_archived_contact_for_new_property_relationship(): void
    {
        DB::table('contacts')->where('id', 'contact-a')->update(['deleted_at' => now()]);
        $repository = new PropertyContactLinkRepository($this->tenant(self::ORG_A));

        $this->expectException(AuthorizationException::class);
        $repository->create([
            'property_id' => 'property-a',
            'contact_id' => 'contact-a',
            'relationship_type' => 'owner',
        ]);
    }

    public function test_rejects_cross_organization_property_or_contact_references(): void
    {
        $repository = new PropertyContactLinkRepository($this->tenant(self::ORG_A));

        $this->expectException(AuthorizationException::class);
        $repository->create([
            'property_id' => 'property-a',
            'contact_id' => 'contact-b',
            'relationship_type' => 'owner',
        ]);
    }

    public function test_updates_active_link_and_soft_deletes_without_erasing_history(): void
    {
        $repository = new PropertyContactLinkRepository($this->tenant(self::ORG_A));
        $created = $repository->create([
            'property_id' => 'property-a',
            'contact_id' => 'contact-a',
            'relationship_type' => 'owner',
            'ownership_percentage' => 25,
        ]);

        $updated = $repository->update((int) $created->id, [
            'ownership_percentage' => 75,
            'notes' => 'Verified ownership record',
        ]);
        $this->assertEquals(75.0, (float) $updated->ownership_percentage);

        $repository->softDelete((int) $created->id);
        $this->assertCount(0, $repository->forProperty('property-a'));
        $this->assertSame(1, DB::table('property_contact_links')->where('id', $created->id)->count());
        $this->assertNotNull(DB::table('property_contact_links')->where('id', $created->id)->value('deleted_at'));
    }

    public function test_combined_active_ownership_percentages_cannot_exceed_100(): void
    {
        $repository = new PropertyContactLinkRepository($this->tenant(self::ORG_A));
        $first = $repository->create([
            'property_id' => 'property-a',
            'contact_id' => 'contact-a',
            'relationship_type' => 'owner',
            'ownership_percentage' => 60,
        ]);
        $second = $repository->create([
            'property_id' => 'property-a',
            'contact_id' => 'contact-a',
            'relationship_type' => 'co-owner',
            'ownership_percentage' => 40,
        ]);

        try {
            $repository->create([
                'property_id' => 'property-a',
                'contact_id' => 'contact-a',
                'relationship_type' => 'co-owner',
                'ownership_percentage' => 0.01,
            ]);
            $this->fail('The combined ownership percentage must not exceed 100%.');
        } catch (InvalidArgumentException) {
            $this->assertCount(2, $repository->forProperty('property-a'));
        }

        try {
            $repository->update((int) $first->id, ['ownership_percentage' => 70]);
            $this->fail('Updating a share must also respect the 100% aggregate limit.');
        } catch (InvalidArgumentException) {
            $this->assertEquals(60.0, (float) $repository->forProperty('property-a')->first()->ownership_percentage);
        }

        $repository->softDelete((int) $second->id);
        $replacement = $repository->create([
            'property_id' => 'property-a',
            'contact_id' => 'contact-a',
            'relationship_type' => 'owner',
            'ownership_percentage' => 40,
        ]);
        $this->assertEquals(40.0, (float) $replacement->ownership_percentage);
    }

    public function test_cannot_update_another_tenants_link_or_change_its_data(): void
    {
        $otherTenant = new PropertyContactLinkRepository($this->tenant(self::ORG_B));
        $created = $otherTenant->create([
            'property_id' => 'property-b',
            'contact_id' => 'contact-b',
            'relationship_type' => 'owner',
            'notes' => 'Original tenant B record',
        ]);

        $tenantA = new PropertyContactLinkRepository($this->tenant(self::ORG_A));

        try {
            $tenantA->update((int) $created->id, [
                'relationship_type' => 'unauthorized-change',
                'notes' => 'Tenant A must not change this',
            ]);
            $this->fail('A tenant must not update another organization\'s link.');
        } catch (ModelNotFoundException) {
            $unchanged = DB::table('property_contact_links')->where('id', $created->id)->first();
            $this->assertSame('owner', $unchanged->relationship_type);
            $this->assertSame('Original tenant B record', $unchanged->notes);
            $this->assertNull($unchanged->deleted_at);
        }
    }

    public function test_cannot_update_or_delete_another_tenants_link(): void
    {
        $otherTenant = new PropertyContactLinkRepository($this->tenant(self::ORG_B));
        $created = $otherTenant->create([
            'property_id' => 'property-b',
            'contact_id' => 'contact-b',
            'relationship_type' => 'owner',
        ]);

        $tenantA = new PropertyContactLinkRepository($this->tenant(self::ORG_A));
        try {
            $tenantA->softDelete((int) $created->id);
            $this->fail('A tenant must not delete another organization\'s link.');
        } catch (ModelNotFoundException) {
            $this->assertSame(1, DB::table('property_contact_links')->where('id', $created->id)->whereNull('deleted_at')->count());
        }
    }

    public function test_rejects_out_of_range_ownership_and_deleted_properties(): void
    {
        $repository = new PropertyContactLinkRepository($this->tenant(self::ORG_A));

        try {
            $repository->create([
                'property_id' => 'property-a',
                'contact_id' => 'contact-a',
                'relationship_type' => 'owner',
                'ownership_percentage' => 100.01,
            ]);
            $this->fail('Ownership percentage above 100 must be rejected.');
        } catch (InvalidArgumentException) {
            $this->assertCount(0, $repository->forProperty('property-a'));
        }

        $this->expectException(AuthorizationException::class);
        $repository->create([
            'property_id' => 'property-deleted',
            'contact_id' => 'contact-a',
            'relationship_type' => 'owner',
        ]);
    }

    public function test_rejects_invalid_relationship_type_and_limit(): void
    {
        $repository = new PropertyContactLinkRepository($this->tenant(self::ORG_A));

        try {
            $repository->create([
                'property_id' => 'property-a',
                'contact_id' => 'contact-a',
                'relationship_type' => str_repeat('x', 65),
            ]);
            $this->fail('An overlong relationship type must be rejected.');
        } catch (InvalidArgumentException) {
            $this->assertCount(0, $repository->forProperty('property-a'));
        }

        $this->expectException(InvalidArgumentException::class);
        $repository->forProperty('property-a', 201);
    }

    public function test_ownership_export_excludes_other_tenants_and_deleted_links(): void
    {
        DB::table('projects')->insert([
            ['id' => 'project-a', 'organization_id' => self::ORG_A, 'name' => 'Tenant A Project'],
            ['id' => 'project-b', 'organization_id' => self::ORG_B, 'name' => 'Tenant B Project'],
        ]);
        DB::table('contacts')->where('id', 'contact-a')->update(['display_name' => 'Tenant A Contact', 'primary_phone' => '9000000001', 'email' => 'a@example.test']);
        DB::table('contacts')->where('id', 'contact-b')->update(['display_name' => 'Tenant B Contact', 'primary_phone' => '9000000002', 'email' => 'b@example.test']);
        DB::table('properties')->where('id', 'property-a')->update(['project_id' => 'project-a', 'flat_number' => 'A-101']);
        DB::table('properties')->where('id', 'property-b')->update(['project_id' => 'project-b', 'flat_number' => 'B-101']);
        $tenantA = new PropertyContactLinkRepository($this->tenant(self::ORG_A));
        $tenantB = new PropertyContactLinkRepository($this->tenant(self::ORG_B));
        $tenantA->create(['property_id' => 'property-a', 'contact_id' => 'contact-a', 'relationship_type' => 'owner', 'ownership_percentage' => 100]);
        $tenantB->create(['property_id' => 'property-b', 'contact_id' => 'contact-b', 'relationship_type' => 'owner', 'ownership_percentage' => 100]);
        $deleted = $tenantA->create(['property_id' => 'property-a', 'contact_id' => 'contact-a', 'relationship_type' => 'former-owner']);
        $tenantA->softDelete((int) $deleted->id);
        $rows = $tenantA->ownershipExportRows();
        $this->assertCount(1, $rows);
        $this->assertSame('Tenant A Project', $rows->first()->project_name);
        $this->assertSame('Tenant A Contact', $rows->first()->contact_name);
        $this->assertSame('A-101', $rows->first()->flat_number);
        $this->assertSame('owner', $rows->first()->relationship_type);
        $this->assertSame(100.0, (float) $rows->first()->ownership_percentage);
    }

    private function tenant(string $organizationId): TenantContext
    {
        $request = Request::create('/test');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationId]);

        return new TenantContext($request);
    }
}

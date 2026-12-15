<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Repositories\Neon\PropertyRepository;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class PropertyProjectLocationTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('properties');
        Schema::dropIfExists('projects');

        Schema::create('projects', function (Blueprint $table): void {
            $table->string('id');
            $table->uuid('organization_id');
            $table->string('name');
            $table->string('district')->nullable();
            $table->string('taluka')->nullable();
            $table->string('village')->nullable();
            $table->string('locality')->nullable();
            $table->string('area_name')->nullable();
            $table->string('city')->nullable();
            $table->string('state')->nullable();
            $table->string('country')->nullable();
            $table->string('postal_code')->nullable();
            $table->string('full_address')->nullable();
            $table->timestamps();
        });

        Schema::create('properties', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('project_id')->nullable();
            $table->boolean('is_deleted')->default(false);
            $table->string('title');
            $table->string('property_type');
            $table->string('price_display')->nullable();
            $table->string('district')->nullable();
            $table->string('taluka')->nullable();
            $table->string('village')->nullable();
            $table->string('locality')->nullable();
            $table->timestamps();
        });
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('properties');
        Schema::dropIfExists('projects');
        parent::tearDown();
    }

    public function test_project_location_overrides_stale_property_location_fields(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-shared-id',
            'organization_id' => self::ORG_A,
            'name' => 'PFRE Test Project',
            'district' => 'Mumbai Suburban',
            'taluka' => 'Borivali',
            'village' => 'Malad',
            'locality' => 'Malad West',
            'city' => 'Mumbai',
            'state' => 'Maharashtra',
            'country' => 'India',
            'postal_code' => '400095',
            'full_address' => 'Marve Road, Malad West, Mumbai',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('properties')->insert([
            'id' => 'property-a',
            'organization_id' => self::ORG_A,
            'project_id' => 'project-shared-id',
            'is_deleted' => false,
            'title' => '2 BHK Apartment',
            'property_type' => 'flat_apartment',
            'price_display' => '₹1.25 Cr',
            'district' => 'Old District',
            'taluka' => 'Old Taluka',
            'village' => 'Old Village',
            'locality' => 'Old Locality',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $property = (new PropertyRepository($this->tenant(self::ORG_A)))->find('property-a');

        $this->assertSame('PFRE Test Project', $property['project_name']);
        $this->assertSame('Mumbai Suburban', $property['display_district']);
        $this->assertSame('Borivali', $property['display_taluka']);
        $this->assertSame('Malad', $property['display_village']);
        $this->assertSame('Malad West', $property['display_locality']);
        $this->assertSame('400095', $property['project_postal_code']);
        $this->assertSame('Marve Road, Malad West, Mumbai', $property['project_full_address']);
    }

    public function test_project_location_lookup_is_constrained_to_the_same_organization(): void
    {
        DB::table('projects')->insert([
            'id' => 'same-project-id',
            'organization_id' => self::ORG_B,
            'name' => 'Other Tenant Project',
            'district' => 'Other District',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('properties')->insert([
            'id' => 'property-a',
            'organization_id' => self::ORG_A,
            'project_id' => 'same-project-id',
            'is_deleted' => false,
            'title' => 'Orphaned cross-tenant link',
            'property_type' => 'flat_apartment',
            'price_display' => 'Price on request',
            'district' => 'Tenant A District',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $property = (new PropertyRepository($this->tenant(self::ORG_A)))->find('property-a');

        $this->assertNull($property['project_name']);
        $this->assertSame('Tenant A District', $property['display_district']);
    }

    private function tenant(string $organizationId): TenantContext
    {
        $request = Request::create('/');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationId]);

        return new TenantContext($request);
    }
}

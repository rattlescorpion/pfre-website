<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\PropertyController;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class PropertyStoreTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('properties');
        Schema::dropIfExists('projects');

        Schema::create('projects', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('name');
            $table->string('district')->nullable();
            $table->string('taluka')->nullable();
            $table->string('village')->nullable();
            $table->string('locality')->nullable();
            $table->string('city')->nullable();
            $table->string('state')->nullable();
            $table->string('postal_code')->nullable();
            $table->string('full_address')->nullable();
            $table->timestamps();
        });

        Schema::create('properties', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('title');
            $table->string('intent');
            $table->string('property_type');
            $table->string('property_category');
            $table->string('project_id')->nullable();
            $table->string('locality');
            $table->text('address')->nullable();
            $table->string('price_display');
            $table->bigInteger('price_numeric')->default(0);
            $table->string('authority_name');
            $table->text('authority_details');
            $table->string('furnishing');
            $table->string('rental_arrangement');
            $table->boolean('is_deleted')->default(false);
            $table->timestamps();
        });
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('properties');
        Schema::dropIfExists('projects');
        parent::tearDown();
    }

    public function test_property_creation_requires_and_links_a_project_in_the_same_organization(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-a',
            'organization_id' => self::ORG_A,
            'name' => 'ORCA HEIGHTS',
            'district' => 'Mumbai Suburban',
            'taluka' => 'Borivali',
            'village' => 'Malad',
            'locality' => 'Malad West',
            'city' => 'Mumbai',
            'state' => 'Maharashtra',
            'postal_code' => '400095',
            'full_address' => 'Marve Road, Malad West, Mumbai',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $request = Request::create('/inventory/properties', 'POST', [
            'name' => '2 BHK Apartment',
            'type' => 'flat_apartment',
            'intent' => 'buy',
            'price' => '12500000',
            'project_id' => 'project-a',
            'address' => 'Flat 1204, B Wing',
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(PropertyController::class)->store($request, new TenantContext($request));

        $this->assertSame(302, $response->getStatusCode());
        $property = DB::table('properties')->first();
        $this->assertSame(self::ORG_A, $property->organization_id);
        $this->assertSame('project-a', $property->project_id);
        $this->assertSame('Malad West', $property->locality);
        $this->assertSame('Flat 1204, B Wing', $property->address);
    }

    public function test_property_creation_rejects_a_project_owned_by_another_organization(): void
    {
        DB::table('projects')->insert([
            'id' => 'project-b',
            'organization_id' => self::ORG_B,
            'name' => 'Other tenant project',
            'district' => 'Other district',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $request = Request::create('/inventory/properties', 'POST', [
            'name' => 'Attempted cross-tenant property',
            'type' => 'flat_apartment',
            'intent' => 'buy',
            'project_id' => 'project-b',
        ]);
        $request->attributes->set('website_tenant', ['organization_id' => self::ORG_A]);

        $response = app(PropertyController::class)->store($request, new TenantContext($request));

        $this->assertSame(302, $response->getStatusCode());
        $this->assertSame(0, DB::table('properties')->count());
        $this->assertSame('Select a project belonging to your organisation.', session('errors')->first('project_id'));
    }
}

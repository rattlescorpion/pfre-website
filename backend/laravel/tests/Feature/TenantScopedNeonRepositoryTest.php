<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Repositories\Neon\ContactRepository;
use App\Repositories\Neon\CrmLeadRepository;
use App\Repositories\Neon\ProjectBuildingRepository;
use App\Repositories\Neon\ProjectRepository;
use App\Repositories\Neon\ProjectUnitConfigurationRepository;
use App\Repositories\Neon\PropertyRepository;
use App\Tenancy\TenantContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class TenantScopedNeonRepositoryTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();

        foreach ([
            'pfre_crm_lead_activity',
            'pfre_crm_leads',
            'contacts',
            'properties',
            'project_floors',
            'project_buildings',
            'project_unit_configurations',
            'projects',
        ] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::create('projects', function (Blueprint $table) {
            $table->string('id')->primary();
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
            $table->timestamp('created_at')->nullable();
        });
        Schema::create('project_buildings', function (Blueprint $table) {
            $table->bigIncrements('id');
            $table->string('project_id');
            $table->uuid('organization_id');
            $table->string('building_name');
            $table->timestampTz('archived_at')->nullable();
            $table->timestamp('created_at')->nullable();
        });
        Schema::create('project_floors', function (Blueprint $table) {
            $table->bigIncrements('id');
            $table->unsignedBigInteger('building_id');
            $table->uuid('organization_id');
            $table->string('floor_label');
            $table->timestampTz('archived_at')->nullable();
            $table->timestamp('created_at')->nullable();
        });
        Schema::create('project_unit_configurations', function (Blueprint $table) {
            $table->bigIncrements('id');
            $table->string('project_id');
            $table->unsignedBigInteger('building_id')->nullable();
            $table->unsignedBigInteger('floor_id')->nullable();
            $table->uuid('organization_id');
            $table->string('configuration_name');
            $table->timestampTz('archived_at')->nullable();
            $table->timestamp('created_at')->nullable();
        });
        Schema::create('properties', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('title');
            $table->string('project_id')->nullable();
            $table->string('district')->nullable();
            $table->string('taluka')->nullable();
            $table->string('village')->nullable();
            $table->string('locality')->nullable();
            $table->boolean('is_deleted')->default(false);
            $table->timestamp('created_at')->nullable();
        });
        Schema::create('contacts', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('display_name');
            $table->string('life_status')->default('alive');
            $table->string('pan_number')->nullable();
            $table->json('raw_json')->nullable();
            $table->timestamp('created_at')->nullable();
        });
        Schema::create('pfre_crm_leads', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->string('name');
            $table->timestamp('deleted_at')->nullable();
            $table->date('follow_up_at')->nullable();
            $table->timestampTz('follow_up_at_time')->nullable();
            $table->json('legacy_payload')->nullable();
            $table->timestamp('created_at')->nullable();
        });
        Schema::create('pfre_crm_lead_activity', function (Blueprint $table) {
            $table->bigIncrements('id');
            $table->string('lead_id');
            $table->uuid('organization_id');
            $table->string('event_type');
            $table->text('description')->default('');
            $table->string('actor_email')->nullable();
            $table->json('event_data')->nullable();
            $table->timestamp('created_at')->nullable();
        });

        DB::table('projects')->insert([
            ['id' => 'project-a', 'organization_id' => self::ORG_A, 'name' => 'A project', 'district' => 'Project District', 'taluka' => 'Project Taluka', 'village' => 'Project Village', 'locality' => 'Project Locality', 'area_name' => 'Project Area', 'city' => 'Mumbai', 'state' => 'Maharashtra', 'country' => 'India', 'postal_code' => '400095', 'full_address' => 'Project Full Address', 'created_at' => now()],
            ['id' => 'project-b', 'organization_id' => self::ORG_B, 'name' => 'B project', 'district' => 'Other District', 'taluka' => null, 'village' => null, 'locality' => null, 'area_name' => null, 'city' => null, 'state' => null, 'country' => null, 'postal_code' => null, 'full_address' => null, 'created_at' => now()],
        ]);
        DB::table('project_buildings')->insert([
            ['id' => 1, 'project_id' => 'project-a', 'organization_id' => self::ORG_A, 'building_name' => 'A tower', 'created_at' => now()],
            ['id' => 2, 'project_id' => 'project-b', 'organization_id' => self::ORG_B, 'building_name' => 'B tower', 'created_at' => now()],
        ]);
        DB::table('project_floors')->insert([
            ['id' => 1, 'building_id' => 1, 'organization_id' => self::ORG_A, 'floor_label' => 'Ground', 'created_at' => now()],
            ['id' => 2, 'building_id' => 2, 'organization_id' => self::ORG_B, 'floor_label' => 'Ground', 'created_at' => now()],
        ]);
        DB::table('project_unit_configurations')->insert([
            ['id' => 1, 'project_id' => 'project-a', 'building_id' => 1, 'floor_id' => 1, 'organization_id' => self::ORG_A, 'configuration_name' => '1BHK 465 sq. ft.', 'created_at' => now()],
            ['id' => 2, 'project_id' => 'project-b', 'building_id' => 2, 'floor_id' => 2, 'organization_id' => self::ORG_B, 'configuration_name' => '2BHK 700 sq. ft.', 'created_at' => now()],
            ['id' => 3, 'project_id' => 'project-a', 'building_id' => 2, 'floor_id' => 2, 'organization_id' => self::ORG_A, 'configuration_name' => 'Cross-tenant building', 'created_at' => now()],
            ['id' => 4, 'project_id' => 'project-a', 'building_id' => 1, 'floor_id' => 2, 'organization_id' => self::ORG_A, 'configuration_name' => 'Cross-tenant floor', 'created_at' => now()],
        ]);
        DB::table('properties')->insert([
            ['id' => 'property-a', 'organization_id' => self::ORG_A, 'title' => 'A property', 'project_id' => 'project-a', 'district' => 'Stale Property District', 'taluka' => 'Stale Property Taluka', 'village' => 'Stale Property Village', 'locality' => 'Stale Property Locality', 'is_deleted' => false, 'created_at' => now()],
            ['id' => 'property-b', 'organization_id' => self::ORG_B, 'title' => 'B property', 'project_id' => 'project-b', 'district' => null, 'taluka' => null, 'village' => null, 'locality' => null, 'is_deleted' => false, 'created_at' => now()],
            ['id' => 'property-a-deleted', 'organization_id' => self::ORG_A, 'title' => 'Deleted', 'project_id' => null, 'district' => null, 'taluka' => null, 'village' => null, 'locality' => null, 'is_deleted' => true, 'created_at' => now()],
        ]);
        DB::table('contacts')->insert([
            ['id' => 'contact-a', 'organization_id' => self::ORG_A, 'display_name' => 'A Contact', 'life_status' => 'alive', 'pan_number' => 'REDACTEDTESTPAN', 'raw_json' => json_encode(['panNumber' => 'REDACTEDTESTPAN']), 'created_at' => now()],
            ['id' => 'contact-b', 'organization_id' => self::ORG_B, 'display_name' => 'B Contact', 'life_status' => 'alive', 'pan_number' => null, 'raw_json' => null, 'created_at' => now()],
            ['id' => 'contact-a-deceased', 'organization_id' => self::ORG_A, 'display_name' => 'Deceased A Contact', 'life_status' => 'deceased', 'pan_number' => null, 'raw_json' => null, 'created_at' => now()],
        ]);
        DB::table('pfre_crm_leads')->insert([
            ['id' => 'lead-a', 'organization_id' => self::ORG_A, 'name' => 'A Lead', 'deleted_at' => null, 'legacy_payload' => json_encode(['sensitive' => 'do-not-expose']), 'created_at' => now()],
            ['id' => 'lead-b', 'organization_id' => self::ORG_B, 'name' => 'B Lead', 'deleted_at' => null, 'legacy_payload' => null, 'created_at' => now()],
            ['id' => 'lead-a-deleted', 'organization_id' => self::ORG_A, 'name' => 'Deleted A Lead', 'deleted_at' => now(), 'legacy_payload' => null, 'created_at' => now()],
        ]);
        DB::table('pfre_crm_lead_activity')->insert([
            ['id' => 1, 'lead_id' => 'lead-a', 'organization_id' => self::ORG_A, 'event_type' => 'call', 'description' => 'Called lead', 'actor_email' => 'agent@example.com', 'event_data' => json_encode(['private' => 'hidden']), 'created_at' => now()],
            ['id' => 2, 'lead_id' => 'lead-b', 'organization_id' => self::ORG_B, 'event_type' => 'email', 'description' => 'Sent email', 'actor_email' => 'other@example.com', 'event_data' => json_encode(['private' => 'hidden']), 'created_at' => now()],
        ]);
    }

    public function test_missing_or_invalid_tenant_context_fails_closed(): void
    {
        $this->expectException(AuthorizationException::class);
        new TenantContext(Request::create('/test'));
    }

    public function test_projects_properties_contacts_and_leads_are_organization_scoped(): void
    {
        $tenant = $this->tenant(self::ORG_A);

        $projects = new ProjectRepository($tenant);
        $properties = new PropertyRepository($tenant);
        $contacts = new ContactRepository($tenant);
        $leads = new CrmLeadRepository($tenant);

        $this->assertSame(['project-a'], $projects->list()->pluck('id')->all());
        $this->assertNull($projects->find('project-b'));
        $this->assertSame(['property-a'], $properties->list()->pluck('id')->all());
        $property = $properties->find('property-a');
        $this->assertSame('A project', $property['project_name']);
        $this->assertSame('Project District', $property['display_district']);
        $this->assertSame('Project Taluka', $property['display_taluka']);
        $this->assertSame('Project Village', $property['display_village']);
        $this->assertSame('Project Locality', $property['display_locality']);
        $this->assertSame('Project Area', $property['project_area_name']);
        $this->assertSame('Mumbai', $property['project_city']);
        $this->assertSame('Project Full Address', $property['project_full_address']);
        $this->assertNull($properties->find('property-b'));
        $this->assertNull($properties->find('property-a-deleted'));
        $this->assertEqualsCanonicalizing(['contact-a', 'contact-a-deceased'], $contacts->list()->pluck('id')->all());
        $this->assertNull($contacts->find('contact-b'));
        $contact = $contacts->find('contact-a');
        $this->assertArrayNotHasKey('pan_number', $contact);
        $this->assertArrayNotHasKey('raw_json', $contact);
        $this->assertSame(['lead-a'], $leads->list()->pluck('id')->all());
        $this->assertNull($leads->find('lead-b'));
        $this->assertNull($leads->find('lead-a-deleted'));
        $lead = $leads->find('lead-a');
        $this->assertArrayNotHasKey('legacy_payload', $lead);
    }

    public function test_project_building_floor_and_configuration_relationships_cannot_cross_tenants(): void
    {
        $tenant = $this->tenant(self::ORG_A);
        $projects = new ProjectRepository($tenant);
        $buildings = new ProjectBuildingRepository($tenant);

        $this->assertSame(['A tower'], $projects->buildings('project-a')->pluck('building_name')->all());
        $this->assertCount(0, $projects->buildings('project-b'));
        $unitConfigurations = new ProjectUnitConfigurationRepository($tenant);
        $this->assertSame(['1BHK 465 sq. ft.'], $unitConfigurations->forProject('project-a')->pluck('configuration_name')->all());
        $this->assertCount(0, $unitConfigurations->forProject('project-b'));
        $this->assertSame(['Ground'], $buildings->floors(1)->pluck('floor_label')->all());
        $this->assertCount(0, $buildings->floors(2));
    }

    public function test_lead_activity_is_scoped_to_the_lead_and_organization(): void
    {
        $leads = new CrmLeadRepository($this->tenant(self::ORG_A));

        $activity = $leads->activity('lead-a');
        $this->assertSame(['call'], $activity->pluck('event_type')->all());
        $this->assertArrayNotHasKey('event_data', (array) $activity->first());
        $this->assertArrayNotHasKey('actor_email', (array) $activity->first());
        $this->assertCount(0, $leads->activity('lead-b'));
    }

    private function tenant(string $organizationId): TenantContext
    {
        $request = Request::create('/test');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationId]);

        return new TenantContext($request);
    }
}

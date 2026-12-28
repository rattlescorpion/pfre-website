<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Repositories\Neon\ContactRepository;
use App\Repositories\Neon\PropertyRepository;
use App\Services\Contacts\ContactWriteService;
use App\Services\Shared\CacheService;
use App\Tenancy\TenantContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

/**
 * Runs only against the PostgreSQL database created by the legacy baseline
 * replay CI job. It never creates, drops, or alters schema objects.
 */
final class LegacySchemaRuntimeIntegrationTest extends TestCase
{
    use DatabaseTransactions;

    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();

        if (DB::connection()->getDriverName() !== 'pgsql') {
            $this->markTestSkipped('Legacy baseline runtime integration requires PostgreSQL.');
        }

        DB::table('organizations')->insert([
            [
                'id' => self::ORG_A,
                'name' => 'PFRE Runtime Test A',
                'legal_name' => 'PFRE Runtime Test A',
                'slug' => 'pfrert-a-'.strtolower(substr(self::ORG_A, 0, 8)),
                'status' => 'active',
            ],
            [
                'id' => self::ORG_B,
                'name' => 'PFRE Runtime Test B',
                'legal_name' => 'PFRE Runtime Test B',
                'slug' => 'pfrert-b-'.strtolower(substr(self::ORG_B, 0, 8)),
                'status' => 'active',
            ],
        ]);
    }

    public function test_contact_write_service_persists_normalized_channels_and_internal_timeline(): void
    {
        $created = $this->contactService(self::ORG_A)->create($this->tenant(self::ORG_A), [
            'first_name' => 'Runtime',
            'last_name' => 'Contact',
            'primary_phone' => '+919900001111',
            'wa_phone' => '+919900001112',
            'email' => 'runtime@example.test',
            'contact_type' => 'Seller',
        ]);

        self::assertTrue($created['created']);
        self::assertSame('Runtime Contact', $created['contact']['display_name']);
        self::assertArrayNotHasKey('pan_number', $created['contact']);
        self::assertArrayNotHasKey('raw_json', $created['contact']);
        self::assertSame(2, DB::table('contact_phone_numbers')->where('organization_id', self::ORG_A)->where('contact_id', $created['contact']['id'])->count());
        self::assertSame(1, DB::table('contact_email_addresses')->where('organization_id', self::ORG_A)->where('contact_id', $created['contact']['id'])->count());
        self::assertSame('contact_created', DB::table('contact_timeline_events')->where('organization_id', self::ORG_A)->where('contact_id', $created['contact']['id'])->value('event_type'));

        DB::table('contact_timeline_events')->insert([
            'organization_id' => self::ORG_A,
            'contact_id' => $created['contact']['id'],
            'event_type' => 'restricted_note',
            'title' => 'Restricted test event',
            'visibility' => 'restricted',
            'occurred_at' => now()->addMinute(),
            'created_at' => now(),
        ]);

        $timeline = (new ContactRepository($this->tenant(self::ORG_A)))->timeline($created['contact']['id']);
        self::assertCount(1, $timeline);
        self::assertSame('contact_created', $timeline->first()->event_type);
    }

    public function test_duplicate_detection_uses_normalized_phone_and_case_insensitive_email(): void
    {
        $service = $this->contactService(self::ORG_A);
        $created = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Original',
            'primary_phone' => '+919900001121',
            'email' => 'normalized@example.test',
        ]);

        self::assertTrue($created['created']);

        DB::table('contacts')->where('id', $created['contact']['id'])->update([
            'primary_phone' => '',
            'email' => null,
        ]);

        $phoneDuplicate = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Phone Duplicate',
            'primary_phone' => '+919900001121',
        ]);
        self::assertFalse($phoneDuplicate['created']);
        self::assertSame($created['contact']['id'], $phoneDuplicate['duplicates'][0]['id']);

        $emailDuplicate = $service->create($this->tenant(self::ORG_A), [
            'first_name' => 'Email Duplicate',
            'email' => 'NORMALIZED@example.test',
        ]);
        self::assertFalse($emailDuplicate['created']);
        self::assertSame($created['contact']['id'], $emailDuplicate['duplicates'][0]['id']);
    }

    public function test_project_location_is_inherited_by_property_through_real_postgresql_schema(): void
    {
        DB::table('projects')->insert([
            'id' => 'runtime-project-a',
            'organization_id' => self::ORG_A,
            'name' => 'Runtime Project',
            'project_type' => 'residential',
            'district' => 'Mumbai Suburban',
            'taluka' => 'Borivali',
            'village' => 'Malad',
            'locality' => 'Malad West',
            'city' => 'Mumbai',
            'state' => 'Maharashtra',
            'country' => 'India',
            'postal_code' => '400095',
            'full_address' => 'Marve Road, Malad West, Mumbai',
        ]);

        DB::table('properties')->insert([
            'id' => 'runtime-property-a',
            'organization_id' => self::ORG_A,
            'project_id' => 'runtime-project-a',
            'title' => 'Runtime 2 BHK',
            'intent' => 'rent',
            'locality' => 'Old copied locality',
            'price_display' => '₹45,000',
            'property_type' => 'flat_apartment',
        ]);

        $property = (new PropertyRepository($this->tenant(self::ORG_A)))->find('runtime-property-a');

        self::assertSame('Runtime Project', $property['project_name']);
        self::assertSame('Mumbai Suburban', $property['display_district']);
        self::assertSame('Borivali', $property['display_taluka']);
        self::assertSame('Malad', $property['display_village']);
        self::assertSame('Malad West', $property['display_locality']);
        self::assertSame('400095', $property['project_postal_code']);
        self::assertSame('Marve Road, Malad West, Mumbai', $property['project_full_address']);
    }

    public function test_application_rejects_assignment_to_another_organizations_team_member(): void
    {
        $memberId = DB::table('pfre_team_members')->insertGetId([
            'organization_id' => self::ORG_B,
            'employee_code' => 'OTHER-001',
            'full_name' => 'Other Organization Agent',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->expectException(ValidationException::class);
        $this->contactService(self::ORG_A)->create($this->tenant(self::ORG_A), [
            'first_name' => 'Should Not Persist',
            'assigned_team_member_id' => $memberId,
        ]);
    }

    public function test_database_rejects_cross_tenant_contact_channel_reference(): void
    {
        $created = $this->contactService(self::ORG_A)->create($this->tenant(self::ORG_A), [
            'first_name' => 'Tenant A Contact',
        ]);

        $this->expectException(QueryException::class);
        DB::table('contact_phone_numbers')->insert([
            'organization_id' => self::ORG_B,
            'contact_id' => $created['contact']['id'],
            'phone_number' => '+919900001199',
            'phone_type' => 'mobile',
            'is_primary' => false,
            'is_whatsapp' => false,
            'created_at' => now(),
        ]);
    }

    public function test_database_rejects_cross_tenant_project_property_reference(): void
    {
        DB::table('projects')->insert([
            'id' => 'runtime-project-b',
            'organization_id' => self::ORG_B,
            'name' => 'Other Tenant Project',
            'project_type' => 'residential',
        ]);

        $this->expectException(QueryException::class);
        DB::table('properties')->insert([
            'id' => 'runtime-property-cross-tenant',
            'organization_id' => self::ORG_A,
            'project_id' => 'runtime-project-b',
            'title' => 'Invalid cross-tenant property',
            'intent' => 'rent',
            'locality' => 'Malad',
            'price_display' => '₹1',
        ]);
    }

    private function contactService(string $organizationId): ContactWriteService
    {
        return new ContactWriteService(new ContactRepository($this->tenant($organizationId)), new CacheService());
    }

    private function tenant(string $organizationId): TenantContext
    {
        $request = Request::create('/runtime-integration');
        $request->attributes->set('website_tenant', ['organization_id' => $organizationId]);

        return new TenantContext($request);
    }
}

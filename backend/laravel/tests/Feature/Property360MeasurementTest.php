<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Controllers\Api\Website\Property360Controller;
use App\Tenancy\TenantContext;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class Property360MeasurementTest extends TestCase
{
    private const ORG_A = '11111111-1111-4111-8111-111111111111';
    private const ORG_B = '22222222-2222-4222-8222-222222222222';
    private const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

    protected function setUp(): void
    {
        parent::setUp();
        Schema::dropIfExists('property_timeline_events');
        Schema::dropIfExists('property_area_measurements');
        Schema::dropIfExists('properties');

        Schema::create('properties', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->uuid('organization_id');
            $table->boolean('is_deleted')->default(false);
        });
        Schema::create('property_area_measurements', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('property_id');
            $table->string('measurement_type');
            $table->decimal('area_value', 20, 4);
            $table->string('area_unit')->default('sq_ft');
            $table->string('measurement_basis')->nullable();
            $table->date('measured_on')->nullable();
            $table->string('source_type')->default('user_reported');
            $table->string('source_reference')->nullable();
            $table->string('verification_status')->default('unverified');
            $table->text('notes')->nullable();
            $table->timestamp('created_at');
            $table->uuid('created_by')->nullable();
            $table->timestamp('superseded_at')->nullable();
        });
        Schema::create('property_timeline_events', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('organization_id');
            $table->string('property_id');
            $table->string('event_type');
            $table->string('title');
            $table->text('description')->nullable();
            $table->timestamp('occurred_at');
            $table->string('source_type')->nullable();
            $table->string('source_id')->nullable();
            $table->string('visibility')->default('internal');
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at');
        });

        DB::table('properties')->insert([
            ['id' => 'property-a', 'organization_id' => self::ORG_A, 'is_deleted' => false],
            ['id' => 'property-b', 'organization_id' => self::ORG_B, 'is_deleted' => false],
            ['id' => 'property-deleted', 'organization_id' => self::ORG_A, 'is_deleted' => true],
        ]);
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('property_timeline_events');
        Schema::dropIfExists('property_area_measurements');
        Schema::dropIfExists('properties');
        parent::tearDown();
    }

    public function test_measurement_submission_supersedes_previous_value_and_records_timeline(): void
    {
        $controller = app(Property360Controller::class);
        $first = $this->measurementRequest([
            'measurement_type' => 'carpet',
            'area_value' => '650',
            'area_unit' => 'sq_ft',
            'source_type' => 'maharera_record',
            'verification_status' => 'government_record_verified',
        ]);
        $firstResponse = $controller->storeMeasurement($first, 'property-a', new TenantContext($first));
        $this->assertSame(201, $firstResponse->getStatusCode());
        $firstId = DB::table('property_area_measurements')->value('id');
        $this->assertSame(self::USER_A, DB::table('property_area_measurements')->value('created_by'));

        $second = $this->measurementRequest([
            'measurement_type' => 'carpet',
            'area_value' => '655',
            'area_unit' => 'sq_ft',
            'source_type' => 'approved_plan',
        ]);
        $secondResponse = $controller->storeMeasurement($second, 'property-a', new TenantContext($second));
        $this->assertSame(201, $secondResponse->getStatusCode());

        $this->assertNotNull(DB::table('property_area_measurements')->where('id', $firstId)->value('superseded_at'));
        $this->assertSame(1, DB::table('property_area_measurements')->where('measurement_type', 'carpet')->whereNull('superseded_at')->count());
        $this->assertSame(2, DB::table('property_area_measurements')->count());
        $this->assertSame(2, DB::table('property_timeline_events')->where('event_type', 'area_measurement_recorded')->count());
    }

    public function test_measurement_submission_rejects_foreign_and_archived_properties(): void
    {
        $controller = app(Property360Controller::class);
        $foreign = $this->measurementRequest(['measurement_type' => 'carpet', 'area_value' => '600']);
        $foreignResponse = $controller->storeMeasurement($foreign, 'property-b', new TenantContext($foreign));
        $this->assertSame(404, $foreignResponse->getStatusCode());

        $archived = $this->measurementRequest(['measurement_type' => 'carpet', 'area_value' => '600']);
        $archivedResponse = $controller->storeMeasurement($archived, 'property-deleted', new TenantContext($archived));
        $this->assertSame(404, $archivedResponse->getStatusCode());

        $this->assertSame(0, DB::table('property_area_measurements')->count());
        $this->assertSame(0, DB::table('property_timeline_events')->count());
    }

    private function measurementRequest(array $payload): Request
    {
        $request = Request::create('/api/website/v1/properties/property-a/measurements', 'POST', $payload);
        $request->attributes->set('website_tenant', [
            'organization_id' => self::ORG_A,
            'user_id' => self::USER_A,
        ]);
        return $request;
    }
}

<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Services\Shared\CacheService;
use App\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class Property360Controller extends BaseApiController
{
    public function __construct(private CacheService $cache)
    {
    }

    private const MEASUREMENT_TYPES = ['carpet','built_up','super_built_up','usable','plot','mofa','builder','balcony','verandah','open_terrace','garage','common_area','other'];
    private const UNITS = ['sq_ft','sq_m','sq_yd','acre','hectare'];
    private const SOURCES = ['user_reported','builder_document','approved_plan','maharera_record','government_record','survey','valuation','other'];
    private const VERIFICATIONS = ['unverified','reported','document_verified','government_record_verified','professionally_measured','disputed'];

    public function index(Request $request, TenantContext $tenant): JsonResponse
    {
        $limit = filter_var($request->query('limit', '200'), FILTER_VALIDATE_INT);
        if ($limit === false || $limit < 1 || $limit > 500) return $this->sendError('Limit must be between 1 and 500.', [], 400);
        $rows = $this->propertyQuery($tenant->organizationId())->orderByDesc('p.updated_at')->orderByDesc('p.created_at')->limit($limit)->get();
        return $this->sendResponse(['properties' => $rows->map(static fn (object $row): array => (array) $row)->all()], 'Properties retrieved.');
    }

    public function show(string $propertyId, Request $request, TenantContext $tenant): JsonResponse
    {
        $property = $this->propertyQuery($tenant->organizationId())->where('p.id', $propertyId)->first();
        if ($property === null) return $this->sendError('Active property not found.', [], 404);

        $organizationId = $tenant->organizationId();
        $measurements = DB::table('property_area_measurements')
            ->where('organization_id', $organizationId)->where('property_id', $propertyId)
            ->orderByDesc('measured_on')->orderByDesc('created_at')->orderByDesc('id')->limit(500)->get();
        $events = DB::table('property_timeline_events')
            ->where('organization_id', $organizationId)->where('property_id', $propertyId)
            ->whereIn('visibility', ['internal', 'customer_visible'])
            ->orderByDesc('occurred_at')->orderByDesc('id')->limit(500)->get();

        return $this->sendResponse([
            'property' => (array) $property,
            'measurements' => $measurements->map(static fn (object $row): array => (array) $row)->all(),
            'events' => $events->map(static fn (object $row): array => (array) $row)->all(),
        ], 'Property 360 record retrieved.');
    }

    public function storeMeasurement(Request $request, string $propertyId, TenantContext $tenant): JsonResponse
    {
        $data = $request->validate([
            'measurement_type' => ['required', 'in:'.implode(',', self::MEASUREMENT_TYPES)],
            'area_value' => ['required', 'numeric', 'gt:0', 'max:1000000000000'],
            'area_unit' => ['sometimes', 'in:'.implode(',', self::UNITS)],
            'measurement_basis' => ['sometimes', 'nullable', 'string', 'max:120'],
            'measured_on' => ['sometimes', 'nullable', 'date'],
            'source_type' => ['sometimes', 'in:'.implode(',', self::SOURCES)],
            'source_reference' => ['sometimes', 'nullable', 'string', 'max:500'],
            'verification_status' => ['sometimes', 'in:'.implode(',', self::VERIFICATIONS)],
            'notes' => ['sometimes', 'nullable', 'string', 'max:4000'],
        ]);
        $organizationId = $tenant->organizationId();
        $actorId = $this->actorId($request);
        $id = DB::transaction(function () use ($data, $organizationId, $propertyId, $actorId): ?int {
            // Lock the active property so concurrent measurement submissions cannot
            // leave multiple unsuperseded values for the same measurement type.
            $property = DB::table('properties')->where('organization_id', $organizationId)
                ->where('id', $propertyId)->where('is_deleted', false)
                ->lockForUpdate()->first(['id']);
            if ($property === null) {
                return null;
            }

            DB::table('property_area_measurements')->where('organization_id', $organizationId)
                ->where('property_id', $propertyId)->where('measurement_type', $data['measurement_type'])
                ->whereNull('superseded_at')->update(['superseded_at' => now()]);

            $measurementId = DB::table('property_area_measurements')->insertGetId($data + [
                'organization_id' => $organizationId, 'property_id' => $propertyId,
                'area_unit' => 'sq_ft', 'source_type' => 'user_reported',
                'verification_status' => 'unverified', 'created_at' => now(), 'created_by' => $actorId,
            ]);
        $this->invalidatePropertyCaches($organizationId);

            if (DB::getSchemaBuilder()->hasTable('property_timeline_events')) {
                DB::table('property_timeline_events')->insert([
                    'organization_id' => $organizationId,
                    'property_id' => $propertyId,
                    'event_type' => 'area_measurement_recorded',
                    'title' => 'Area measurement recorded',
                    'description' => $data['measurement_type'].' measurement: '.$data['area_value'].' '.($data['area_unit'] ?? 'sq_ft'),
                    'occurred_at' => now(),
                    'source_type' => 'property_area_measurement',
                    'source_id' => (string) $measurementId,
                    'visibility' => 'internal',
                    'created_by' => $actorId,
                    'created_at' => now(),
                ]);
            }

            return (int) $measurementId;
        });

        if ($id === null) {
            return $this->sendError('Active property not found.', [], 404);
        }

        $measurement = DB::table('property_area_measurements')->where('organization_id', $organizationId)->where('id', $id)->first();
        return $this->sendResponse((array) $measurement, 'Area measurement saved.', 201);
    }

    public function storeTimelineEvent(Request $request, string $propertyId, TenantContext $tenant): JsonResponse
    {
        $data = $request->validate([
            'event_type' => ['required', 'string', 'max:100'],
            'title' => ['required', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'occurred_at' => ['sometimes', 'nullable', 'date'],
            'visibility' => ['sometimes', 'in:internal'],
            'source_type' => ['sometimes', 'nullable', 'string', 'max:100'],
            'source_id' => ['sometimes', 'nullable', 'string', 'max:255'],
        ]);
        $organizationId = $tenant->organizationId();
        if (!$this->activePropertyExists($organizationId, $propertyId)) return $this->sendError('Active property not found.', [], 404);
        $id = DB::table('property_timeline_events')->insertGetId($data + [
            'organization_id' => $organizationId, 'property_id' => $propertyId,
            'occurred_at' => now(), 'visibility' => 'internal',
            'created_at' => now(), 'created_by' => $this->actorId($request),
        ]);
        $this->invalidatePropertyCaches($organizationId);
        $event = DB::table('property_timeline_events')->where('organization_id', $organizationId)->where('id', $id)->first();
        return $this->sendResponse((array) $event, 'Property timeline event saved.', 201);
    }

    private function invalidatePropertyCaches(string $organizationId): void
    {
        DB::afterCommit(function () use ($organizationId): void {
            $this->cache->invalidateTenantGroup($organizationId, 'properties');
        });
    }

    private function propertyQuery(string $organizationId): \Illuminate\Database\Query\Builder
    {
        return DB::table('properties as p')
            ->leftJoin('projects as pr', function ($join): void {
                $join->on('pr.id', '=', 'p.project_id')->on('pr.organization_id', '=', 'p.organization_id');
            })
            ->where('p.organization_id', $organizationId)->where('p.is_deleted', false)
            ->select([
                'p.id','p.title','p.intent','p.locality','p.address','p.project_id','p.building_id','p.floor_id',
                'p.unit_configuration_id','p.flat_number','p.carpet_area','p.built_up_area','p.super_built_up_area',
                'p.usable_area','p.mofa_area','p.builder_area','p.plot_area','p.area_type','p.created_at','p.updated_at',
                'pr.name as project_name','pr.district as project_district','pr.taluka as project_taluka',
                'pr.village as project_village','pr.city as project_city','pr.state as project_state',
                'pr.postal_code as project_postal_code','pr.full_address as project_full_address',
            ]);
    }

    private function activePropertyExists(string $organizationId, string $propertyId): bool
    {
        return DB::table('properties')->where('organization_id', $organizationId)->where('id', $propertyId)->where('is_deleted', false)->exists();
    }

    private function actorId(Request $request): ?string
    {
        $context = $request->attributes->get('website_tenant', []);
        $id = is_array($context) ? ($context['user_id'] ?? null) : null;
        return is_string($id) && Str::isUuid($id) ? $id : null;
    }


}

<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Auth\WebsiteTenantPrincipal;
use App\Repositories\Neon\PropertyRepository;
use App\Services\Shared\CacheService;
use App\Tenancy\TenantContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\View\View;

final class PropertyController extends Controller
{
    public function __construct(private CacheService $cache)
    {
    }

    public function index(Request $request, PropertyRepository $properties): View
    {
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'intent' => ['nullable', 'in:buy,rent,commercial,lease'],
            'type' => ['nullable', 'in:flat_apartment,shop,office,plot,villa'],
            'publication_status' => ['nullable', 'in:draft,published,unpublished'],
        ]);
        $propertiesPage = $properties->searchForWorkspace($filters, 25);
        $propertiesPage->getCollection()->transform(static function ($property): object {
            $property->name = $property->title;
            $property->type = $property->property_type;
            $property->price = $property->price_display;
            $property->locality = $property->display_locality;
            return $property;
        });

        return view('properties.index', [
            'properties' => $propertiesPage,
            'filters' => array_merge(['search' => '', 'intent' => '', 'type' => '', 'publication_status' => ''], $filters),
        ]);
    }

    public function show(string $propertyId, PropertyRepository $properties, TenantContext $tenant, Request $request): View
    {
        $property = $properties->find($propertyId);
        abort_if($property === null, 404);
        $property = (object) $property;
        $organizationId = $tenant->organizationId();
        $principal = $request->user();
        $canViewContacts = $principal instanceof WebsiteTenantPrincipal && $principal->hasPermission('contacts.view');
        $canManageOwnership = $canViewContacts && $principal->hasPermission('sales.manage') && $principal->hasPermission('contacts.manage');
        $canManageMeasurements = $principal instanceof WebsiteTenantPrincipal && $principal->hasPermission('sales.manage');

        $timeline = DB::getSchemaBuilder()->hasTable('property_timeline_events')
            ? DB::table('property_timeline_events')->where('organization_id', $organizationId)
                ->where('property_id', $propertyId)->where('visibility', 'internal')
                ->orderByDesc('occurred_at')->limit(100)->get(['event_type', 'title', 'description', 'occurred_at', 'created_by'])
            : collect();
        $measurements = DB::getSchemaBuilder()->hasTable('property_area_measurements')
            ? DB::table('property_area_measurements')->where('organization_id', $organizationId)
                ->where('property_id', $propertyId)
                ->orderByDesc('measured_on')->orderByDesc('created_at')->orderByDesc('id')->limit(250)->get()
            : collect();

        $ownershipLinks = collect();
        $contactOptions = collect();
        if ($canViewContacts && DB::getSchemaBuilder()->hasTable('property_contact_links') && DB::getSchemaBuilder()->hasTable('contacts')) {
            $ownershipLinks = DB::table('property_contact_links as l')
                ->leftJoin('contacts as c', function ($join): void {
                    $join->on('c.id', '=', 'l.contact_id')->on('c.organization_id', '=', 'l.organization_id');
                })
                ->where('l.organization_id', $organizationId)->where('l.property_id', $propertyId)
                ->whereNull('l.deleted_at')->orderByDesc('l.is_primary')->orderBy('c.display_name')
                ->get(['l.id', 'l.contact_id', 'l.relationship_type', 'l.ownership_percentage', 'l.is_primary',
                    'l.valid_from', 'l.valid_to', 'l.verification_status', 'l.source_reference', 'l.notes',
                    'c.display_name', 'c.primary_phone', 'c.email', 'c.deleted_at as contact_deleted_at']);
            $contactOptions = DB::table('contacts')->where('organization_id', $organizationId)
                ->whereNull('deleted_at')->orderBy('display_name')
                ->get(['id', 'display_name', 'primary_phone', 'email']);
        }

        return view('properties.show', compact(
            'property', 'timeline', 'measurements', 'ownershipLinks', 'contactOptions',
            'canViewContacts', 'canManageOwnership', 'canManageMeasurements'
        ));
    }

    public function edit(string $propertyId, PropertyRepository $properties, TenantContext $tenant): View
    {
        $property = $properties->find($propertyId);
        abort_if($property === null, 404);
        $property = (object) $property;
        $organizationId = $tenant->organizationId();
        $projects = DB::table('projects')->where('organization_id', $organizationId)
            ->where('project_status', '<>', 'archived')
            ->orderBy('name')->get(['id', 'name', 'district', 'taluka', 'village']);
        $buildings = DB::table('project_buildings')->where('organization_id', $organizationId)
            ->where('project_id', $property->project_id)->whereNull('archived_at')->orderBy('building_name')->get(['id', 'building_name', 'building_type']);
        $floors = DB::table('project_floors')->where('organization_id', $organizationId)
            ->whereIn('building_id', $buildings->pluck('id'))->whereNull('project_floors.archived_at')->orderBy('floor_number')->get(['id', 'building_id', 'floor_label']);
        $configurations = DB::table('project_unit_configurations')->where('organization_id', $organizationId)
            ->where('project_id', $property->project_id)->whereNull('archived_at')->orderBy('configuration_name')->get(['id', 'building_id', 'floor_id', 'configuration_name', 'series_label', 'bedroom_count']);
        return view('properties.edit', compact('property', 'projects', 'buildings', 'floors', 'configurations'));
    }

    public function update(Request $request, string $propertyId, TenantContext $tenant): RedirectResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'type' => ['required', 'in:flat_apartment,shop,office,plot,villa'],
            'intent' => ['required', 'in:buy,rent,commercial,lease'],
            'price' => ['nullable', 'numeric', 'min:0'],
            'project_id' => ['required', 'string', 'max:255'],
            'building_id' => ['nullable', 'integer', 'min:1'],
            'floor_id' => ['nullable', 'integer', 'min:1'],
            'unit_configuration_id' => ['nullable', 'integer', 'min:1'],
            'address' => ['nullable', 'string', 'max:2000'],
        ]);
        $organizationId = $tenant->organizationId();
        $outcome = DB::transaction(function () use ($data, $organizationId, $propertyId): array {
            $property = DB::table('properties')->where('organization_id', $organizationId)
                ->where('id', $propertyId)->where('is_deleted', false)->lockForUpdate()->first();
            if ($property === null) return ['status' => 'not_found'];
            $project = DB::table('projects')->where('organization_id', $organizationId)
                ->where('id', $data['project_id'])->where('project_status', '<>', 'archived')
                ->lockForUpdate()->first(['id', 'locality']);
            if ($project === null) return ['status' => 'invalid', 'field' => 'project_id', 'message' => 'Select an active project belonging to your organisation.'];
            $buildingId = $data['building_id'] ?? null;
            $floorId = $data['floor_id'] ?? null;
            $configurationId = $data['unit_configuration_id'] ?? null;
            $problem = $this->lockAndValidateActiveStructure($organizationId, $project->id, $buildingId, $floorId, $configurationId);
            if ($problem !== null) return $problem;
            $price = ($data['price'] ?? '') !== '' ? (float) $data['price'] : null;
            DB::table('properties')->where('organization_id', $organizationId)->where('id', $propertyId)->update([
                'title' => trim($data['name']), 'property_type' => $data['type'], 'intent' => $data['intent'],
                'price_numeric' => $price === null ? 0 : (int) $price,
                'price_display' => $price === null ? 'Price on request' : '₹'.number_format($price, 0, '.', ','),
                'project_id' => $project->id, 'building_id' => $buildingId, 'floor_id' => $floorId,
                'unit_configuration_id' => $configurationId, 'locality' => $project->locality ?? '',
                'address' => trim((string) ($data['address'] ?? '')) ?: null, 'updated_at' => now(),
            ]);
            return ['status' => 'updated'];
        });
        if ($outcome['status'] === 'not_found') abort(404);
        if ($outcome['status'] === 'invalid') return back()->withErrors([$outcome['field'] => $outcome['message']])->withInput();
        $this->invalidatePropertyCaches($organizationId);
        $this->recordTimeline($request, $tenant, $propertyId, 'property_updated', 'Property updated');
        return redirect()->route('inventory.properties.show', $propertyId)->with('success', 'Property updated successfully.');
    }

    public function archive(string $propertyId, TenantContext $tenant, ?Request $request = null): RedirectResponse
    {
        $updated = DB::table('properties')->where('organization_id',$tenant->organizationId())->where('id',$propertyId)->where('is_deleted',false)
            ->update(['is_deleted'=>true,'deleted_at'=>now(),'updated_at'=>now()]);
        abort_if($updated===0,404);
        $this->invalidatePropertyCaches($tenant->organizationId());
        $this->recordTimeline($request ?? request(), $tenant, $propertyId, 'property_archived', 'Property archived');
        return redirect()->route('inventory.properties.index')->with('success','Property archived. Its history is retained.');
    }

    public function create(Request $request, TenantContext $tenant): View
    {
        $projects = DB::table('projects')
            ->where('organization_id', $tenant->organizationId())
            ->where('project_status', '<>', 'archived')
            ->orderBy('name')
            ->get(['id', 'name', 'district', 'taluka', 'village', 'locality', 'city', 'state', 'postal_code', 'full_address']);

        $buildings = DB::table('project_buildings')
            ->where('organization_id', $tenant->organizationId())->whereNull('archived_at')
            ->orderBy('building_name')
            ->get(['id', 'project_id', 'building_name', 'building_type', 'parent_building_id']);
        $floors = DB::table('project_floors')
            ->join('project_buildings', function ($join) use ($tenant): void {
                $join->on('project_buildings.id', '=', 'project_floors.building_id')
                    ->where('project_buildings.organization_id', '=', $tenant->organizationId());
            })
            ->where('project_floors.organization_id', $tenant->organizationId())
            ->whereNull('project_floors.archived_at')->whereNull('project_buildings.archived_at')
            ->orderBy('project_floors.floor_number')
            ->get(['project_floors.id', 'project_floors.building_id', 'project_floors.floor_label', 'project_floors.floor_number']);
        $configurations = DB::table('project_unit_configurations')
            ->where('organization_id', $tenant->organizationId())->whereNull('archived_at')
            ->orderBy('configuration_name')
            ->get(['id', 'project_id', 'building_id', 'floor_id', 'configuration_name', 'series_label', 'bedroom_count', 'configuration_code']);

        $defaultProjectId = (string) $request->query('project_id', '');
        return view('properties.create', compact('projects', 'buildings', 'floors', 'configurations', 'defaultProjectId'));
    }

    public function store(Request $request, TenantContext $tenant): RedirectResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'type' => ['required', 'in:flat_apartment,shop,office,plot,villa'],
            'intent' => ['required', 'in:buy,rent,commercial,lease'],
            'price' => ['nullable', 'numeric', 'min:0'],
            'project_id' => ['required', 'string', 'max:255'],
            'building_id' => ['nullable', 'integer', 'min:1'],
            'floor_id' => ['nullable', 'integer', 'min:1'],
            'unit_configuration_id' => ['nullable', 'integer', 'min:1'],
            'address' => ['nullable', 'string', 'max:2000'],
        ]);
        $organizationId = $tenant->organizationId();
        $propertyId = (string) Str::uuid();
        $outcome = DB::transaction(function () use ($data, $organizationId, $propertyId): array {
            $project = DB::table('projects')->where('organization_id', $organizationId)
                ->where('id', $data['project_id'])->where('project_status', '<>', 'archived')
                ->lockForUpdate()->first(['id', 'locality']);
            if ($project === null) return ['status' => 'invalid', 'field' => 'project_id', 'message' => 'Select an active project belonging to your organisation.'];
            $buildingId = $data['building_id'] ?? null;
            $floorId = $data['floor_id'] ?? null;
            $configurationId = $data['unit_configuration_id'] ?? null;
            $problem = $this->lockAndValidateActiveStructure($organizationId, $project->id, $buildingId, $floorId, $configurationId);
            if ($problem !== null) return $problem;
            $price = ($data['price'] ?? '') !== '' ? (float) $data['price'] : null;
            DB::table('properties')->insert([
                'id' => $propertyId, 'organization_id' => $organizationId, 'title' => trim($data['name']),
                'intent' => $data['intent'], 'property_type' => $data['type'], 'property_category' => 'private',
                'project_id' => $project->id, 'building_id' => $buildingId, 'floor_id' => $floorId,
                'unit_configuration_id' => $configurationId, 'locality' => $project->locality ?? '',
                'address' => trim((string) ($data['address'] ?? '')) ?: null,
                'price_display' => $price === null ? 'Price on request' : '₹'.number_format($price, 0, '.', ','),
                'price_numeric' => $price === null ? 0 : (int) $price,
                'authority_name' => '', 'authority_details' => '', 'furnishing' => '',
                'rental_arrangement' => 'standard_rent', 'is_deleted' => false,
                'created_at' => now(), 'updated_at' => now(),
            ]);
            return ['status' => 'created'];
        });
        if ($outcome['status'] === 'invalid') return back()->withErrors([$outcome['field'] => $outcome['message']])->withInput();
        $this->invalidatePropertyCaches($organizationId);
        $this->recordTimeline($request, $tenant, $propertyId, 'property_created', 'Property created');
        return redirect()->route('inventory.properties.show', $propertyId)->with('success', 'Property added to your workspace.');
    }

    private function invalidatePropertyCaches(string $organizationId): void
    {
        DB::afterCommit(function () use ($organizationId): void {
            $this->cache->invalidateTenantGroup($organizationId, 'properties');
            $this->cache->invalidateTenantGroup($organizationId, 'project_structure');
            $this->cache->invalidateTenantGroup($organizationId, 'projects');
        });
    }

    private function lockAndValidateActiveStructure(string $organizationId, string $projectId, int|string|null $buildingId, int|string|null $floorId, int|string|null $configurationId): ?array
    {
        if ($floorId !== null && $buildingId === null) {
            return ['status' => 'invalid', 'field' => 'floor_id', 'message' => 'Select a building before selecting a floor.'];
        }
        if ($buildingId !== null) {
            $building = DB::table('project_buildings')->where('organization_id', $organizationId)
                ->where('project_id', $projectId)->where('id', $buildingId)
                ->whereNull('archived_at')->lockForUpdate()->first();
            if ($building === null) return ['status' => 'invalid', 'field' => 'building_id', 'message' => 'Select an active building belonging to the selected project.'];
        }
        if ($floorId !== null) {
            $floor = DB::table('project_floors')->where('organization_id', $organizationId)
                ->where('building_id', $buildingId)->where('id', $floorId)
                ->whereNull('archived_at')->lockForUpdate()->first();
            if ($floor === null) return ['status' => 'invalid', 'field' => 'floor_id', 'message' => 'Select an active floor belonging to the selected building.'];
        }
        if ($configurationId !== null) {
            $configuration = DB::table('project_unit_configurations')->where('organization_id', $organizationId)
                ->where('project_id', $projectId)->where('id', $configurationId)
                ->whereNull('archived_at')->lockForUpdate()->first();
            if ($configuration === null
                || ($configuration->building_id !== null && (string) $configuration->building_id !== (string) $buildingId)
                || ($configuration->floor_id !== null && (string) $configuration->floor_id !== (string) $floorId)) {
                return ['status' => 'invalid', 'field' => 'unit_configuration_id', 'message' => 'Select an active unit configuration consistent with the selected project, building and floor.'];
            }
        }
        return null;
    }

    private function recordTimeline(Request $request, TenantContext $tenant, string $propertyId, string $eventType, string $title): void
    {
        if (!DB::getSchemaBuilder()->hasTable('property_timeline_events')) {
            return;
        }
        $context = $request->attributes->get('website_tenant', []);
        $actorId = is_array($context) && is_string($context['user_id'] ?? null) ? $context['user_id'] : null;

        DB::table('property_timeline_events')->insert([
            'organization_id' => $tenant->organizationId(),
            'property_id' => $propertyId,
            'event_type' => $eventType,
            'title' => $title,
            'description' => 'Recorded from Omni 360 Property 360 workspace.',
            'occurred_at' => now(),
            'source_type' => 'omni_360',
            'source_id' => $propertyId,
            'visibility' => 'internal',
            'created_by' => $actorId,
            'created_at' => now(),
        ]);
    }

}
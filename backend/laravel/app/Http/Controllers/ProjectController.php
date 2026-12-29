<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Services\Shared\CacheService;
use App\Tenancy\TenantContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\View\View;

final class ProjectController extends Controller
{
    public function __construct(private CacheService $cache)
    {
    }

    public function index(Request $request, TenantContext $tenant): View
    {
        $query = DB::table('projects')->where('organization_id', $tenant->organizationId());
        $search = trim((string) $request->query('search', ''));
        $status = trim((string) $request->query('status', ''));
        if ($search !== '') {
            $query->where(function ($q) use ($search): void {
                $like = '%'.$search.'%';
                $needle = mb_strtolower($like);
                $q->whereRaw('LOWER(name) LIKE ?', [$needle])
                    ->orWhereRaw('LOWER(developer_name) LIKE ?', [$needle])
                    ->orWhereRaw('LOWER(project_rera_id) LIKE ?', [$needle])
                    ->orWhereRaw('LOWER(locality) LIKE ?', [$needle])
                    ->orWhereRaw('LOWER(district) LIKE ?', [$needle]);
            });
        }
        if ($status !== '') $query->where('project_status', $status);
        $projects = $query->orderByDesc('updated_at')->orderBy('id')->paginate(25)->withQueryString();
        return view('projects.index', compact('projects', 'search', 'status'));
    }

    public function create(): View
    {
        return view('projects.form', ['project' => null, 'statuses' => $this->statuses(), 'selectedPropertyTypes' => []]);
    }

    public function store(Request $request, TenantContext $tenant): RedirectResponse
    {
        $data = $this->validated($request, true);
        $id = (string) Str::uuid();
        DB::table('projects')->insert($data + [
            'id' => $id, 'organization_id' => $tenant->organizationId(),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->invalidateProjectCaches($tenant->organizationId());
        $this->recordAudit($request, $tenant, $id, 'project.created');
        return redirect()->route('inventory.projects.show', $id)->with('success', 'Project created successfully.');
    }

    public function show(string $projectId, TenantContext $tenant, Request $request): View
    {
        $project = DB::table('projects')->where('organization_id', $tenant->organizationId())->where('id', $projectId)->first();
        abort_if($project === null, 404);
        $propertyCount = DB::table('properties')->where('organization_id', $tenant->organizationId())->where('project_id', $projectId)->where('is_deleted', false)->count();
        $companies = DB::getSchemaBuilder()->hasTable('companies')
            ? DB::table('companies')->where('organization_id', $tenant->organizationId())
                ->whereNull('deleted_at')->orderBy('legal_name')->get(['id', 'legal_name', 'trade_name'])
            : collect();
        $companyLinks = DB::getSchemaBuilder()->hasTable('project_company_links')
            ? DB::table('project_company_links as pcl')
                ->join('companies as c', function ($join): void {
                    $join->on('c.id', '=', 'pcl.company_id')->on('c.organization_id', '=', 'pcl.organization_id');
                })
                ->where('pcl.organization_id', $tenant->organizationId())
                ->where('pcl.project_id', $projectId)->whereNull('pcl.deleted_at')
                ->orderByDesc('pcl.is_primary_promoter')->orderBy('c.legal_name')
                ->get(['pcl.id', 'pcl.relationship_type', 'pcl.is_primary_promoter', 'pcl.valid_from', 'pcl.valid_to', 'pcl.verification_status', 'pcl.source_reference', 'pcl.notes', 'c.legal_name', 'c.trade_name'])
            : collect();
        $buildingsQuery = DB::getSchemaBuilder()->hasTable('project_buildings')
            ? DB::table('project_buildings')->where('organization_id', $tenant->organizationId())->where('project_id', $projectId)
            : null;
        $buildings = $buildingsQuery ? (clone $buildingsQuery)->whereNull('archived_at')->orderBy('building_name')->get() : collect();
        $archivedBuildings = $buildingsQuery ? (clone $buildingsQuery)->whereNotNull('archived_at')->orderBy('building_name')->get() : collect();

        $floorsQuery = DB::getSchemaBuilder()->hasTable('project_floors')
            ? DB::table('project_floors')->where('organization_id', $tenant->organizationId())
            : null;
        $projectBuildingIds = $buildings->pluck('id')->merge($archivedBuildings->pluck('id'))->unique()->values();
        $floors = $floorsQuery ? (clone $floorsQuery)->whereIn('building_id', $buildings->pluck('id'))->whereNull('archived_at')->orderBy('floor_number')->get() : collect();
        $archivedFloors = $floorsQuery ? (clone $floorsQuery)->whereIn('building_id', $projectBuildingIds)->whereNotNull('archived_at')->orderBy('building_id')->orderBy('floor_number')->get() : collect();

        $configurationsQuery = DB::getSchemaBuilder()->hasTable('project_unit_configurations')
            ? DB::table('project_unit_configurations')->where('organization_id', $tenant->organizationId())->where('project_id', $projectId)
            : null;
        $configurations = $configurationsQuery ? (clone $configurationsQuery)->whereNull('archived_at')->orderBy('configuration_name')->get() : collect();
        $archivedConfigurations = $configurationsQuery ? (clone $configurationsQuery)->whereNotNull('archived_at')->orderBy('configuration_name')->get() : collect();
        $timeline = DB::getSchemaBuilder()->hasTable('website_audit_events')
            ? DB::table('website_audit_events')->where('organization_id', $tenant->organizationId())
                ->where('entity_type', 'project')->where('entity_id', $projectId)
                ->orderByDesc('created_at')->limit(100)->get(['action_key', 'metadata', 'created_at'])
            : collect();
        return view('projects.show', compact('project', 'propertyCount', 'companies', 'companyLinks', 'timeline', 'buildings', 'floors', 'configurations', 'archivedBuildings', 'archivedFloors', 'archivedConfigurations'));
    }

    public function edit(string $projectId, TenantContext $tenant): View
    {
        $project = DB::table('projects')->where('organization_id', $tenant->organizationId())->where('id', $projectId)->first();
        abort_if($project === null, 404);
        return view('projects.form', ['project' => $project, 'statuses' => $this->statuses(), 'selectedPropertyTypes' => $this->parsePostgresTextArray($project->property_types ?? '{}')]);
    }

    public function update(Request $request, string $projectId, TenantContext $tenant): RedirectResponse
    {
        $data = $this->validated($request, false);
        $updated = DB::table('projects')->where('organization_id', $tenant->organizationId())->where('id', $projectId)->update($data + ['updated_at' => now()]);
        abort_if($updated === 0 && !DB::table('projects')->where('organization_id', $tenant->organizationId())->where('id', $projectId)->exists(), 404);
        $this->invalidateProjectCaches($tenant->organizationId());
        $this->recordAudit($request, $tenant, $projectId, 'project.updated');
        return redirect()->route('inventory.projects.show', $projectId)->with('success', 'Project updated successfully.');
    }

    public function storeCompanyLink(Request $request, string $projectId, TenantContext $tenant): RedirectResponse
    {
        $data = $request->validate([
            'company_id' => ['required', 'uuid'],
            'relationship_type' => ['required', 'in:promoter,developer,landowner,joint_venture_partner,contractor,architect,consultant,sales_partner,other'],
            'is_primary_promoter' => ['sometimes', 'boolean'],
            'valid_from' => ['nullable', 'date'],
            'valid_to' => ['nullable', 'date', 'after_or_equal:valid_from'],
            'verification_status' => ['required', 'in:unverified,reported,document_verified,government_record_verified,disputed'],
            'source_reference' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);

        $organizationId = $tenant->organizationId();
        $outcome = DB::transaction(function () use ($data, $organizationId, $projectId): string {
            // Serialize primary-promoter changes and ensure the project cannot be
            // archived between validation and relationship creation.
            $project = DB::table('projects')->where('organization_id', $organizationId)
                ->where('id', $projectId)->where('project_status', '<>', 'archived')
                ->lockForUpdate()->first(['id']);
            if ($project === null) {
                return 'project_not_found';
            }

            $companyExists = DB::table('companies')->where('organization_id', $organizationId)
                ->where('id', $data['company_id'])->whereNull('deleted_at')->exists();
            if (!$companyExists) {
                return 'company_invalid';
            }

            if ((bool) ($data['is_primary_promoter'] ?? false)) {
                DB::table('project_company_links')->where('organization_id', $organizationId)
                    ->where('project_id', $projectId)->whereNull('deleted_at')
                    ->update(['is_primary_promoter' => false, 'updated_at' => now()]);
            }

            DB::table('project_company_links')->insert([
                'organization_id' => $organizationId,
                'project_id' => $projectId,
                'company_id' => $data['company_id'],
                'relationship_type' => $data['relationship_type'],
                'is_primary_promoter' => (bool) ($data['is_primary_promoter'] ?? false),
                'valid_from' => $data['valid_from'] ?? null,
                'valid_to' => $data['valid_to'] ?? null,
                'verification_status' => $data['verification_status'],
                'source_reference' => $data['source_reference'] ?? null,
                'notes' => $data['notes'] ?? null,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            return 'linked';
        });

        if ($outcome === 'project_not_found') {
            abort(404);
        }
        if ($outcome === 'company_invalid') {
            return back()->withErrors(['company_id' => 'Select an active company belonging to your organisation.'])->withInput();
        }

        $this->invalidateProjectCaches($organizationId);
        $this->recordAudit($request, $tenant, $projectId, 'project.company_linked');

        return redirect()->route('inventory.projects.show', $projectId)->with('success', 'Company relationship added to project.');
    }

    public function archiveCompanyLink(Request $request, string $projectId, int $linkId, TenantContext $tenant): RedirectResponse
    {
        $updated = DB::table('project_company_links')->where('organization_id', $tenant->organizationId())
            ->where('project_id', $projectId)->where('id', $linkId)->whereNull('deleted_at')
            ->update(['deleted_at' => now(), 'updated_at' => now()]);

        abort_if($updated === 0, 404);
        $this->invalidateProjectCaches($tenant->organizationId());
        $this->recordAudit($request, $tenant, $projectId, 'project.company_link_archived');

        return redirect()->route('inventory.projects.show', $projectId)->with('success', 'Company relationship archived. Company and project records were retained.');
    }

    public function archive(string $projectId, TenantContext $tenant, ?Request $request = null): RedirectResponse
    {
        $outcome = DB::transaction(function () use ($projectId, $tenant): string {
            $project = DB::table('projects')
                ->where('organization_id', $tenant->organizationId())
                ->where('id', $projectId)
                ->lockForUpdate()
                ->first(['id']);

            if ($project === null) {
                return 'not_found';
            }

            // Serialize project archival with property creation/update, which also
            // locks the parent project before validating its active state.
            $hasActiveProperties = DB::table('properties')
                ->where('organization_id', $tenant->organizationId())
                ->where('project_id', $projectId)
                ->where('is_deleted', false)
                ->exists();

            if ($hasActiveProperties) {
                return 'active_properties';
            }

            DB::table('projects')
                ->where('organization_id', $tenant->organizationId())
                ->where('id', $projectId)
                ->update(['project_status' => 'archived', 'updated_at' => now()]);

            return 'archived';
        });

        if ($outcome === 'not_found') {
            abort(404);
        }

        if ($outcome === 'active_properties') {
            return back()->withErrors([
                'project' => 'Archive or reassign all active properties before archiving this project. No property records were changed.',
            ])->withInput();
        }

        $this->invalidateProjectCaches($tenant->organizationId());
        $this->recordAudit($request ?? request(), $tenant, $projectId, 'project.archived');

        return redirect()->route('inventory.projects.index')->with('success', 'Project archived. Its history is retained.');
    }



    public function storeBuilding(Request $request, string $projectId, TenantContext $tenant): RedirectResponse
    {
        $data = $request->validate([
            'building_name' => ['required', 'string', 'max:255'],
            'building_code' => ['nullable', 'string', 'max:80'],
            'building_type' => ['required', 'in:tower,wing,block,phase,other'],
            'construction_status' => ['required', 'in:unknown,planning,upcoming,under_construction,ready,completed,on_hold'],
            'total_floor_count' => ['nullable', 'integer', 'min:0', 'max:300'],
            'ground_floor_included' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);
        $organizationId = $tenant->organizationId();
        abort_unless(DB::table('projects')->where('organization_id', $organizationId)->where('id', $projectId)->exists(), 404);
        DB::table('project_buildings')->insert($data + [
            'organization_id' => $organizationId, 'project_id' => $projectId,
            'ground_floor_included' => (bool) ($data['ground_floor_included'] ?? false),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->invalidateProjectCaches($organizationId);
        $this->recordAudit($request, $tenant, $projectId, 'project.building_created');
        return redirect()->route('inventory.projects.show', $projectId)->with('success', 'Building added to project.');
    }

    public function storeFloor(Request $request, string $projectId, int $buildingId, TenantContext $tenant): RedirectResponse
    {
        $data = $request->validate([
            'floor_number' => ['nullable', 'integer', 'min:-10', 'max:300'],
            'floor_label' => ['required', 'string', 'max:100'],
            'floor_type' => ['required', 'in:basement,ground,podium,habitable,terrace,mechanical,amenity,other'],
            'is_habitable' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);
        $organizationId = $tenant->organizationId();
        $building = DB::table('project_buildings')->where('organization_id', $organizationId)
            ->where('project_id', $projectId)->where('id', $buildingId)->first();
        abort_if($building === null, 404);
        DB::table('project_floors')->insert($data + [
            'organization_id' => $organizationId, 'building_id' => $buildingId,
            'is_habitable' => (bool) ($data['is_habitable'] ?? false), 'created_at' => now(),
        ]);
        $this->invalidateProjectCaches($organizationId);
        $this->recordAudit($request, $tenant, $projectId, 'project.floor_created');
        return redirect()->route('inventory.projects.show', $projectId)->with('success', 'Floor added to building.');
    }

    public function storeUnitConfiguration(Request $request, string $projectId, TenantContext $tenant): RedirectResponse
    {
        $data = $request->validate([
            'building_id' => ['nullable', 'integer', 'min:1'],
            'floor_id' => ['nullable', 'integer', 'min:1'],
            'configuration_name' => ['required', 'string', 'max:160'],
            'configuration_code' => ['nullable', 'string', 'max:80'],
            'series_label' => ['nullable', 'string', 'max:120'],
            'bedroom_count' => ['nullable', 'numeric', 'min:0', 'max:20'],
            'carpet_area_min' => ['nullable', 'numeric', 'min:0'],
            'carpet_area_max' => ['nullable', 'numeric', 'gte:carpet_area_min'],
            'area_unit' => ['required', 'in:sq_ft,sq_m,sq_yd'],
            'price_min' => ['nullable', 'numeric', 'min:0'],
            'price_max' => ['nullable', 'numeric', 'gte:price_min'],
            'availability_status' => ['required', 'in:unknown,available,limited,sold_out,not_launched,on_hold'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);
        $organizationId = $tenant->organizationId();
        abort_unless(DB::table('projects')->where('organization_id', $organizationId)->where('id', $projectId)->exists(), 404);
        $buildingId = $data['building_id'] ?? null;
        $floorId = $data['floor_id'] ?? null;
        if ($buildingId !== null && !DB::table('project_buildings')->where('organization_id', $organizationId)->where('project_id', $projectId)->where('id', $buildingId)->exists()) {
            return back()->withErrors(['building_id' => 'Select a building in this project.'])->withInput();
        }
        if ($floorId !== null && ($buildingId === null || !DB::table('project_floors')->where('organization_id', $organizationId)->where('building_id', $buildingId)->where('id', $floorId)->exists())) {
            return back()->withErrors(['floor_id' => 'Select a floor in the selected building.'])->withInput();
        }
        DB::table('project_unit_configurations')->insert($data + [
            'organization_id' => $organizationId, 'project_id' => $projectId,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->invalidateProjectCaches($organizationId);
        $this->recordAudit($request, $tenant, $projectId, 'project.unit_configuration_created');
        return redirect()->route('inventory.projects.show', $projectId)->with('success', 'Unit configuration added to project.');
    }

    public function updateBuilding(Request $request, string $projectId, int $buildingId, TenantContext $tenant): RedirectResponse
    {
        $data = $request->validate([
            'building_name' => ['required', 'string', 'max:255'],
            'building_code' => ['nullable', 'string', 'max:80'],
            'building_type' => ['required', 'in:tower,wing,block,phase,other'],
            'construction_status' => ['required', 'in:unknown,planning,upcoming,under_construction,ready,completed,on_hold'],
            'total_floor_count' => ['nullable', 'integer', 'min:0', 'max:300'],
            'ground_floor_included' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);
        $organizationId = $tenant->organizationId();
        $exists = DB::table('project_buildings')->where('organization_id', $organizationId)
            ->where('project_id', $projectId)->where('id', $buildingId)->exists();
        abort_unless($exists, 404);
        $data['ground_floor_included'] = (bool) ($data['ground_floor_included'] ?? false);
        DB::table('project_buildings')->where('organization_id', $organizationId)
            ->where('project_id', $projectId)->where('id', $buildingId)
            ->update($data + ['updated_at' => now()]);
        $this->invalidateProjectCaches($organizationId);
        $this->recordAudit($request, $tenant, $projectId, 'project.building_updated');
        return redirect()->route('inventory.projects.show', $projectId)->with('success', 'Building updated.');
    }

    public function updateFloor(Request $request, string $projectId, int $buildingId, int $floorId, TenantContext $tenant): RedirectResponse
    {
        $data = $request->validate([
            'floor_number' => ['nullable', 'integer', 'min:-10', 'max:300'],
            'floor_label' => ['required', 'string', 'max:100'],
            'floor_type' => ['required', 'in:basement,ground,podium,habitable,terrace,mechanical,amenity,other'],
            'is_habitable' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);
        $organizationId = $tenant->organizationId();
        $exists = DB::table('project_floors as f')
            ->join('project_buildings as b', function ($join): void {
                $join->on('b.id', '=', 'f.building_id')->on('b.organization_id', '=', 'f.organization_id');
            })
            ->where('f.organization_id', $organizationId)->where('b.project_id', $projectId)
            ->where('f.building_id', $buildingId)->where('f.id', $floorId)->exists();
        abort_unless($exists, 404);
        $data['is_habitable'] = (bool) ($data['is_habitable'] ?? false);
        DB::table('project_floors')->where('organization_id', $organizationId)
            ->where('building_id', $buildingId)->where('id', $floorId)->update($data);
        $this->invalidateProjectCaches($organizationId);
        $this->recordAudit($request, $tenant, $projectId, 'project.floor_updated');
        return redirect()->route('inventory.projects.show', $projectId)->with('success', 'Floor updated.');
    }

    public function updateUnitConfiguration(Request $request, string $projectId, int $configurationId, TenantContext $tenant): RedirectResponse
    {
        $data = $request->validate([
            'building_id' => ['nullable', 'integer', 'min:1'],
            'floor_id' => ['nullable', 'integer', 'min:1'],
            'configuration_name' => ['required', 'string', 'max:160'],
            'configuration_code' => ['nullable', 'string', 'max:80'],
            'series_label' => ['nullable', 'string', 'max:120'],
            'bedroom_count' => ['nullable', 'numeric', 'min:0', 'max:20'],
            'carpet_area_min' => ['nullable', 'numeric', 'min:0'],
            'carpet_area_max' => ['nullable', 'numeric', 'gte:carpet_area_min'],
            'area_unit' => ['required', 'in:sq_ft,sq_m,sq_yd'],
            'price_min' => ['nullable', 'numeric', 'min:0'],
            'price_max' => ['nullable', 'numeric', 'gte:price_min'],
            'availability_status' => ['required', 'in:unknown,available,limited,sold_out,not_launched,on_hold'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);
        $organizationId = $tenant->organizationId();
        $exists = DB::table('project_unit_configurations')->where('organization_id', $organizationId)
            ->where('project_id', $projectId)->where('id', $configurationId)->exists();
        abort_unless($exists, 404);
        $buildingId = $data['building_id'] ?? null;
        $floorId = $data['floor_id'] ?? null;
        if ($buildingId !== null && !DB::table('project_buildings')->where('organization_id', $organizationId)->where('project_id', $projectId)->where('id', $buildingId)->exists()) {
            return back()->withErrors(['building_id' => 'Select a building in this project.'])->withInput();
        }
        if ($floorId !== null && ($buildingId === null || !DB::table('project_floors')->where('organization_id', $organizationId)->where('building_id', $buildingId)->where('id', $floorId)->exists())) {
            return back()->withErrors(['floor_id' => 'Select a floor in the selected building.'])->withInput();
        }
        DB::table('project_unit_configurations')->where('organization_id', $organizationId)
            ->where('project_id', $projectId)->where('id', $configurationId)
            ->update($data + ['updated_at' => now()]);
        $this->invalidateProjectCaches($organizationId);
        $this->recordAudit($request, $tenant, $projectId, 'project.unit_configuration_updated');
        return redirect()->route('inventory.projects.show', $projectId)->with('success', 'Unit configuration updated.');
    }

    private function recordAudit(Request $request, TenantContext $tenant, string $projectId, string $action): void
    {
        $context = $request->attributes->get('website_tenant', []);
        $userId = is_array($context) ? ($context['user_id'] ?? null) : null;
        $membershipId = is_array($context) ? ($context['membership_id'] ?? null) : null;

        if (!is_string($userId) || !is_string($membershipId) || !DB::getSchemaBuilder()->hasTable('website_audit_events')) {
            return;
        }

        DB::table('website_audit_events')->insert([
            'organization_id' => $tenant->organizationId(),
            'user_id' => $userId,
            'membership_id' => $membershipId,
            'action_key' => $action,
            'entity_type' => 'project',
            'entity_id' => $projectId,
            'http_method' => $request->method(),
            'request_path' => $request->path(),
            'request_id' => $request->headers->get('X-Request-ID'),
            'status_code' => 200,
            'ip_address' => $request->ip(),
            'user_agent' => substr((string) $request->userAgent(), 0, 1000),
            'metadata' => json_encode(['source' => 'Omni 360 Project 360'], JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
    }

    private function validated(Request $request, bool $creating): array
    {
        $data = $request->validate([
            'name' => [$creating ? 'required' : 'sometimes', 'string', 'max:255'],
            'project_type' => [$creating ? 'required' : 'sometimes', 'in:residential,commercial,mixed'],
            'property_types' => ['sometimes', 'array'],
            'property_types.*' => ['string', 'max:80'],
            'developer_name' => ['nullable', 'string', 'max:255'],
            'project_status' => ['sometimes', 'string', 'max:80'],
            'project_rera_id' => ['nullable', 'string', 'max:120'],
            'society_formed' => ['sometimes', 'boolean'],
            'society_name' => ['nullable', 'string', 'max:255'],
            'default_building_name' => ['nullable', 'string', 'max:255'],
            'road' => ['nullable', 'string', 'max:255'],
            'locality' => ['nullable', 'string', 'max:255'],
            'area_name' => ['nullable', 'string', 'max:255'],
            'city' => ['sometimes', 'string', 'max:120'],
            'district' => ['nullable', 'string', 'max:120'],
            'state' => ['sometimes', 'string', 'max:120'],
            'country' => ['sometimes', 'string', 'max:120'],
            'taluka' => ['nullable', 'string', 'max:120'],
            'village' => ['nullable', 'string', 'max:120'],
            'police_station' => ['nullable', 'string', 'max:160'],
            'post_office' => ['nullable', 'string', 'max:160'],
            'postal_code' => ['nullable', 'string', 'max:20'],
            'landmark' => ['nullable', 'string', 'max:255'],
            'full_address' => ['nullable', 'string', 'max:2000'],
            'land_area' => ['nullable', 'numeric', 'min:0'],
            'land_area_unit' => ['nullable', 'string', 'max:40'],
            'description' => ['nullable', 'string', 'max:10000'],
            'notes' => ['nullable', 'string', 'max:10000'],
        ]);
        if ($creating || $request->boolean('property_types_present')) $data['property_types'] = array_values($data['property_types'] ?? []);
        $data['society_formed'] = (bool) ($data['society_formed'] ?? false);
        if (array_key_exists('property_types', $data)) $data['property_types'] = $this->postgresTextArray($data['property_types']);
        $data['project_status'] = $data['project_status'] ?? 'unknown';
        $data['city'] = $data['city'] ?? 'Mumbai';
        $data['state'] = $data['state'] ?? 'Maharashtra';
        $data['country'] = $data['country'] ?? 'India';
        return $data;
    }

    private function invalidateProjectCaches(string $organizationId): void
    {
        DB::afterCommit(function () use ($organizationId): void {
            $this->cache->invalidateTenantGroup($organizationId, 'projects');
            $this->cache->invalidateTenantGroup($organizationId, 'project_structure');
            $this->cache->invalidateTenantGroup($organizationId, 'properties');
        });
    }

    private function parsePostgresTextArray(string $value): array
    {
        $value = trim($value);
        if ($value === '' || $value === '{}') return [];
        return array_values(array_filter(array_map(
            static fn (string $item): string => trim($item, '"'),
            explode(',', trim($value, '{}'))
        ), static fn (string $item): bool => $item !== ''));
    }

    private function postgresTextArray(array $values): string
    {
        $escaped = array_map(static function ($value): string {
            $value = str_replace(['\\', '"'], ['\\\\', '\\"'], (string) $value);
            return '"' . $value . '"';
        }, $values);
        return '{' . implode(',', $escaped) . '}';
    }

    private function statuses(): array
    {
        return ['unknown' => 'Unknown', 'planning' => 'Planning', 'under_construction' => 'Under construction', 'ready' => 'Ready', 'completed' => 'Completed', 'on_hold' => 'On hold', 'archived' => 'Archived'];
    }
}

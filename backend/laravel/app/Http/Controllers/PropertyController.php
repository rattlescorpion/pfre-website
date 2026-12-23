<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Repositories\Neon\PropertyRepository;
use App\Tenancy\TenantContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\View\View;

final class PropertyController extends Controller
{
    public function index(PropertyRepository $properties): View
    {
        $rows = $properties->list(200);
        $list = $rows->map(static function ($property): object {
            $property->name = $property->title;
            $property->type = $property->property_type;
            $property->price = $property->price_display;
            $property->locality = $property->display_locality;
            return $property;
        });

        return view('properties.index', ['properties' => $list]);
    }

    public function show(string $propertyId, PropertyRepository $properties): View
    {
        $property = $properties->find($propertyId);
        abort_if($property === null, 404);
        $property = (object) $property;
        return view('properties.show', compact('property'));
    }

    public function edit(string $propertyId, PropertyRepository $properties, TenantContext $tenant): View
    {
        $property = $properties->find($propertyId);
        abort_if($property === null, 404);
        $property = (object) $property;
        $organizationId = $tenant->organizationId();
        $projects = DB::table('projects')->where('organization_id', $organizationId)
            ->orderBy('name')->get(['id', 'name', 'district', 'taluka', 'village']);
        $buildings = DB::table('project_buildings')->where('organization_id', $organizationId)
            ->where('project_id', $property->project_id)->orderBy('building_name')->get(['id', 'building_name', 'building_type']);
        $floors = DB::table('project_floors')->where('organization_id', $organizationId)
            ->whereIn('building_id', $buildings->pluck('id'))->orderBy('floor_number')->get(['id', 'building_id', 'floor_label']);
        $configurations = DB::table('project_unit_configurations')->where('organization_id', $organizationId)
            ->where('project_id', $property->project_id)->orderBy('configuration_name')->get(['id', 'building_id', 'floor_id', 'configuration_name', 'series_label', 'bedroom_count']);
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
        $project = DB::table('projects')->where('organization_id', $organizationId)->where('id', $data['project_id'])->first(['id', 'locality']);
        abort_if($project === null, 422, 'Select a project belonging to your organisation.');
        $buildingId = $data['building_id'] ?? null;
        $floorId = $data['floor_id'] ?? null;
        $configurationId = $data['unit_configuration_id'] ?? null;
        if ($floorId !== null && ($buildingId === null || !DB::table('project_floors')->where('organization_id',$organizationId)->where('building_id',$buildingId)->where('id',$floorId)->exists())) {
            return back()->withErrors(['floor_id' => 'Select a floor belonging to the selected building.'])->withInput();
        }
        if ($buildingId !== null && !DB::table('project_buildings')->where('organization_id',$organizationId)->where('project_id',$project->id)->where('id',$buildingId)->exists()) {
            return back()->withErrors(['building_id' => 'Select a building belonging to the selected project.'])->withInput();
        }
        if ($configurationId !== null) {
            $configuration = DB::table('project_unit_configurations')->where('organization_id',$organizationId)
                ->where('project_id',$project->id)->where('id',$configurationId)->first();
            if ($configuration === null
                || ($configuration->building_id !== null && (string)$configuration->building_id !== (string)$buildingId)
                || ($configuration->floor_id !== null && (string)$configuration->floor_id !== (string)$floorId)) {
                return back()->withErrors(['unit_configuration_id' => 'Select a configuration consistent with the selected project, building and floor.'])->withInput();
            }
        }
        $price = ($data['price'] ?? '') !== '' ? (float)$data['price'] : null;
        $updated = DB::table('properties')->where('organization_id',$organizationId)->where('id',$propertyId)->where('is_deleted',false)->update([
            'title' => trim($data['name']), 'property_type' => $data['type'], 'intent' => $data['intent'],
            'price_numeric' => $price === null ? 0 : (int)$price,
            'price_display' => $price === null ? 'Price on request' : '₹'.number_format($price,0,'.',','),
            'project_id' => $project->id, 'building_id' => $buildingId, 'floor_id' => $floorId,
            'unit_configuration_id' => $configurationId, 'locality' => $project->locality ?? '',
            'address' => trim((string)($data['address'] ?? '')) ?: null, 'updated_at' => now(),
        ]);
        abort_if($updated === 0 && !DB::table('properties')->where('organization_id',$organizationId)->where('id',$propertyId)->where('is_deleted',false)->exists(),404);
        return redirect()->route('inventory.properties.show',$propertyId)->with('success','Property updated successfully.');
    }

    public function archive(string $propertyId, TenantContext $tenant): RedirectResponse
    {
        $updated = DB::table('properties')->where('organization_id',$tenant->organizationId())->where('id',$propertyId)->where('is_deleted',false)
            ->update(['is_deleted'=>true,'deleted_at'=>now(),'updated_at'=>now()]);
        abort_if($updated===0,404);
        return redirect()->route('inventory.properties.index')->with('success','Property archived. Its history is retained.');
    }

    public function create(Request $request, TenantContext $tenant): View
    {
        $projects = DB::table('projects')
            ->where('organization_id', $tenant->organizationId())
            ->orderBy('name')
            ->get(['id', 'name', 'district', 'taluka', 'village', 'locality', 'city', 'state', 'postal_code', 'full_address']);

        $buildings = DB::table('project_buildings')
            ->where('organization_id', $tenant->organizationId())
            ->orderBy('building_name')
            ->get(['id', 'project_id', 'building_name', 'building_type', 'parent_building_id']);
        $floors = DB::table('project_floors')
            ->join('project_buildings', function ($join) use ($tenant): void {
                $join->on('project_buildings.id', '=', 'project_floors.building_id')
                    ->where('project_buildings.organization_id', '=', $tenant->organizationId());
            })
            ->where('project_floors.organization_id', $tenant->organizationId())
            ->orderBy('project_floors.floor_number')
            ->get(['project_floors.id', 'project_floors.building_id', 'project_floors.floor_label', 'project_floors.floor_number']);
        $configurations = DB::table('project_unit_configurations')
            ->where('organization_id', $tenant->organizationId())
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

        $project = DB::table('projects')
            ->where('organization_id', $tenant->organizationId())
            ->where('id', $data['project_id'])
            ->first(['id', 'name', 'district', 'taluka', 'village', 'locality', 'full_address']);
        if ($project === null) {
            return back()->withErrors(['project_id' => 'Select a project belonging to your organisation.'])->withInput();
        }

        $buildingId = $data['building_id'] ?? null;
        $floorId = $data['floor_id'] ?? null;
        $configurationId = $data['unit_configuration_id'] ?? null;

        if ($floorId !== null && $buildingId === null) {
            return back()->withErrors(['floor_id' => 'Select a building before selecting a floor.'])->withInput();
        }
        if ($buildingId !== null && ! DB::table('project_buildings')
            ->where('organization_id', $tenant->organizationId())
            ->where('project_id', $project->id)
            ->where('id', $buildingId)
            ->exists()) {
            return back()->withErrors(['building_id' => 'Select a building belonging to the selected project.'])->withInput();
        }
        if ($floorId !== null && ! DB::table('project_floors')
            ->where('organization_id', $tenant->organizationId())
            ->where('building_id', $buildingId)
            ->where('id', $floorId)
            ->exists()) {
            return back()->withErrors(['floor_id' => 'Select a floor belonging to the selected building.'])->withInput();
        }
        if ($configurationId !== null) {
            $configuration = DB::table('project_unit_configurations')
                ->where('organization_id', $tenant->organizationId())
                ->where('project_id', $project->id)
                ->where('id', $configurationId)
                ->first();
            if ($configuration === null
                || ($configuration->building_id !== null && (string) $configuration->building_id !== (string) $buildingId)
                || ($configuration->floor_id !== null && (string) $configuration->floor_id !== (string) $floorId)) {
                return back()->withErrors(['unit_configuration_id' => 'Select a unit configuration consistent with the selected project, building and floor.'])->withInput();
            }
        }

        $priceDisplay = isset($data['price']) && $data['price'] !== ''
            ? '₹' . number_format((float) $data['price'], 0, '.', ',')
            : 'Price on request';

        $unitAddress = trim((string) ($data['address'] ?? ''));
        $fullAddress = $unitAddress !== '' ? $unitAddress : null;

        DB::table('properties')->insert([
            'id' => (string) Str::uuid(),
            'organization_id' => $tenant->organizationId(),
            'title' => trim($data['name']),
            'intent' => $data['intent'],
            'property_type' => $data['type'],
            'property_category' => 'private',
            'project_id' => $project->id,
            'building_id' => $buildingId,
            'floor_id' => $floorId,
            'unit_configuration_id' => $configurationId,
            'locality' => $project->locality ?? '',
            'address' => $fullAddress,
            'price_display' => $priceDisplay,
            'price_numeric' => isset($data['price']) ? (int) $data['price'] : 0,
            'authority_name' => '',
            'authority_details' => '',
            'furnishing' => '',
            'rental_arrangement' => 'standard_rent',
            'is_deleted' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return redirect()->route('inventory.properties.index')
            ->with('success', 'Property added to your workspace.');
    }
}

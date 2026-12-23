<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Tenancy\TenantContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\View\View;

final class ProjectController extends Controller
{
    public function index(Request $request, TenantContext $tenant): View
    {
        $query = DB::table('projects')->where('organization_id', $tenant->organizationId());
        $search = trim((string) $request->query('search', ''));
        $status = trim((string) $request->query('status', ''));
        if ($search !== '') {
            $query->where(function ($q) use ($search): void {
                $like = '%'.$search.'%';
                $q->where('name', 'ilike', $like)->orWhere('developer_name', 'ilike', $like)
                    ->orWhere('project_rera_id', 'ilike', $like)->orWhere('locality', 'ilike', $like)
                    ->orWhere('district', 'ilike', $like);
            });
        }
        if ($status !== '') $query->where('project_status', $status);
        $projects = $query->orderByDesc('updated_at')->limit(200)->get();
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
        return redirect()->route('inventory.projects.show', $id)->with('success', 'Project created successfully.');
    }

    public function show(string $projectId, TenantContext $tenant): View
    {
        $project = DB::table('projects')->where('organization_id', $tenant->organizationId())->where('id', $projectId)->first();
        abort_if($project === null, 404);
        $propertyCount = DB::table('properties')->where('organization_id', $tenant->organizationId())->where('project_id', $projectId)->where('is_deleted', false)->count();
        return view('projects.show', compact('project', 'propertyCount'));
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
        return redirect()->route('inventory.projects.show', $projectId)->with('success', 'Project updated successfully.');
    }

    public function archive(string $projectId, TenantContext $tenant): RedirectResponse
    {
        $exists = DB::table('projects')->where('organization_id', $tenant->organizationId())->where('id', $projectId)->exists();
        abort_unless($exists, 404);
        DB::table('projects')->where('organization_id', $tenant->organizationId())->where('id', $projectId)
            ->update(['project_status' => 'archived', 'updated_at' => now()]);
        return redirect()->route('inventory.projects.index')->with('success', 'Project archived. Existing properties and project history are retained.');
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

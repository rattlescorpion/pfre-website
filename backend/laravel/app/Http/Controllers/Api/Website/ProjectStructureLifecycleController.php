<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Services\Shared\CacheService;
use App\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class ProjectStructureLifecycleController extends BaseApiController
{
    public function __construct(private CacheService $cache)
    {
    }

    public function archiveBuilding(Request $request, int $buildingId, TenantContext $tenant): JsonResponse
    {
        return $this->archive($request, $tenant->organizationId(), 'project_buildings', $buildingId, 'project_building');
    }

    public function restoreBuilding(Request $request, int $buildingId, TenantContext $tenant): JsonResponse
    {
        return $this->restore($request, $tenant->organizationId(), 'project_buildings', $buildingId, 'project_building');
    }

    public function archiveFloor(Request $request, int $floorId, TenantContext $tenant): JsonResponse
    {
        return $this->archive($request, $tenant->organizationId(), 'project_floors', $floorId, 'project_floor');
    }

    public function restoreFloor(Request $request, int $floorId, TenantContext $tenant): JsonResponse
    {
        return $this->restore($request, $tenant->organizationId(), 'project_floors', $floorId, 'project_floor');
    }

    public function archiveUnitConfiguration(Request $request, int $configurationId, TenantContext $tenant): JsonResponse
    {
        return $this->archive($request, $tenant->organizationId(), 'project_unit_configurations', $configurationId, 'project_unit_configuration');
    }

    public function restoreUnitConfiguration(Request $request, int $configurationId, TenantContext $tenant): JsonResponse
    {
        return $this->restore($request, $tenant->organizationId(), 'project_unit_configurations', $configurationId, 'project_unit_configuration');
    }

    private function archive(Request $request, string $organizationId, string $table, int $id, string $entityType): JsonResponse
    {
        $data = $request->validate(['reason' => ['sometimes', 'nullable', 'string', 'max:2000']]);

        $result = DB::transaction(function () use ($request, $organizationId, $table, $id, $entityType, $data): array {
            $record = DB::table($table)->where('organization_id', $organizationId)->where('id', $id)->lockForUpdate()->first();
            if ($record === null) return ['status' => 'not_found'];
            if ($record->archived_at !== null) return ['status' => 'already_archived', 'record' => $record];

            $blockers = $this->archiveBlockers($organizationId, $table, $record);
            if ($blockers !== []) return ['status' => 'blocked', 'blockers' => $blockers];

            $actorId = $this->actorId($request);
            $changes = [
                'archived_at' => now(),
                'archived_by_user_id' => $actorId,
                'archive_reason' => $data['reason'] ?? null,
            ];
            if ($table !== 'project_floors') $changes['updated_at'] = now();
            DB::table($table)->where('organization_id', $organizationId)->where('id', $id)->update($changes);
        $this->invalidateStructureCaches($organizationId);
            $this->audit($request, $organizationId, $entityType, (string) $id, 'archive', $data['reason'] ?? null);
            return ['status' => 'archived', 'record' => DB::table($table)->where('organization_id', $organizationId)->where('id', $id)->first()];
        });

        if ($result['status'] === 'not_found') return $this->sendError('Structure record not found.', [], 404);
        if ($result['status'] === 'blocked') return $this->sendError('This structure cannot be archived while active linked records exist.', ['blockers' => $result['blockers']], 409);
        return $this->sendResponse((array) $result['record'], $result['status'] === 'already_archived' ? 'Structure is already archived.' : 'Structure archived.');
    }

    private function restore(Request $request, string $organizationId, string $table, int $id, string $entityType): JsonResponse
    {
        $result = DB::transaction(function () use ($request, $organizationId, $table, $id, $entityType): array {
            $record = DB::table($table)->where('organization_id', $organizationId)->where('id', $id)->lockForUpdate()->first();
            if ($record === null) return ['status' => 'not_found'];
            if ($record->archived_at === null) return ['status' => 'already_active'];

            if (!$this->restoreParentsActive($organizationId, $table, $record)) return ['status' => 'blocked'];

            $changes = ['archived_at' => null, 'archived_by_user_id' => null, 'archive_reason' => null];
            if ($table !== 'project_floors') $changes['updated_at'] = now();
            DB::table($table)->where('organization_id', $organizationId)->where('id', $id)->update($changes);
        $this->invalidateStructureCaches($organizationId);
            $this->audit($request, $organizationId, $entityType, (string) $id, 'restore', null);
            return ['status' => 'restored', 'record' => DB::table($table)->where('organization_id', $organizationId)->where('id', $id)->first()];
        });

        if ($result['status'] === 'not_found') return $this->sendError('Structure record not found.', [], 404);
        if ($result['status'] === 'blocked') return $this->sendError('Restore the parent structure first.', [], 409);
        if ($result['status'] === 'already_active') return $this->sendResponse(['id' => $id, 'archived_at' => null], 'Structure is already active.');
        return $this->sendResponse((array) $result['record'], 'Structure restored.');
    }

    private function archiveBlockers(string $organizationId, string $table, object $record): array
    {
        $blockers = [];
        if ($table === 'project_unit_configurations') {
            $count = DB::table('properties')->where('organization_id', $organizationId)->where('unit_configuration_id', $record->id)->where('is_deleted', false)->count();
            if ($count > 0) $blockers['active_properties'] = $count;
        } elseif ($table === 'project_floors') {
            $properties = DB::table('properties')->where('organization_id', $organizationId)->where('floor_id', $record->id)->where('is_deleted', false)->count();
            $configurations = DB::table('project_unit_configurations')->where('organization_id', $organizationId)->where('floor_id', $record->id)->whereNull('archived_at')->count();
            if ($properties > 0) $blockers['active_properties'] = $properties;
            if ($configurations > 0) $blockers['active_unit_configurations'] = $configurations;
        } else {
            $properties = DB::table('properties')->where('organization_id', $organizationId)->where('building_id', $record->id)->where('is_deleted', false)->count();
            $floors = DB::table('project_floors')->where('organization_id', $organizationId)->where('building_id', $record->id)->whereNull('archived_at')->count();
            $configurations = DB::table('project_unit_configurations')->where('organization_id', $organizationId)->where('building_id', $record->id)->whereNull('archived_at')->count();
            $children = DB::table('project_buildings')->where('organization_id', $organizationId)->where('parent_building_id', $record->id)->whereNull('archived_at')->count();
            if ($properties > 0) $blockers['active_properties'] = $properties;
            if ($floors > 0) $blockers['active_floors'] = $floors;
            if ($configurations > 0) $blockers['active_unit_configurations'] = $configurations;
            if ($children > 0) $blockers['active_child_buildings'] = $children;
        }
        return $blockers;
    }

    private function restoreParentsActive(string $organizationId, string $table, object $record): bool
    {
        if ($table === 'project_buildings') {
            if ($record->parent_building_id === null) return true;
            return DB::table('project_buildings')->where('organization_id', $organizationId)->where('project_id', $record->project_id)->where('id', $record->parent_building_id)->whereNull('archived_at')->exists();
        }
        if ($table === 'project_floors') {
            return DB::table('project_buildings')->where('organization_id', $organizationId)->where('id', $record->building_id)->whereNull('archived_at')->exists();
        }

        if (!DB::table('projects')->where('organization_id', $organizationId)->where('id', $record->project_id)->exists()) return false;
        if ($record->building_id !== null && !DB::table('project_buildings')->where('organization_id', $organizationId)->where('project_id', $record->project_id)->where('id', $record->building_id)->whereNull('archived_at')->exists()) return false;
        if ($record->floor_id !== null && !DB::table('project_floors')->where('organization_id', $organizationId)->where('building_id', $record->building_id)->where('id', $record->floor_id)->whereNull('archived_at')->exists()) return false;
        return true;
    }

    private function invalidateStructureCaches(string $organizationId): void
    {
        DB::afterCommit(function () use ($organizationId): void {
            $this->cache->invalidateTenantGroup($organizationId, 'projects');
            $this->cache->invalidateTenantGroup($organizationId, 'project_structure');
            $this->cache->invalidateTenantGroup($organizationId, 'properties');
        });
    }

    private function actorId(Request $request): string
    {
        $context = $request->attributes->get('website_tenant', []);
        $id = is_array($context) ? ($context['user_id'] ?? null) : null;
        if (!is_string($id) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i', $id)) {
            throw new \RuntimeException('Authenticated actor is required for archive audit events.');
        }
        return $id;
    }

    private function audit(Request $request, string $organizationId, string $entityType, string $entityId, string $action, ?string $reason): void
    {
        $context = $request->attributes->get('website_tenant', []);
        if (!is_array($context) || !is_string($context['membership_id'] ?? null)) {
            throw new \RuntimeException('Authenticated membership is required for archive audit events.');
        }
        DB::table('website_audit_events')->insert([
            'organization_id' => $organizationId,
            'user_id' => $this->actorId($request),
            'membership_id' => $context['membership_id'],
            'action_key' => 'project_structure:'.$action,
            'entity_type' => $entityType,
            'entity_id' => $entityId,
            'http_method' => strtoupper($request->method()),
            'request_path' => '/'.ltrim($request->path(), '/'),
            'request_id' => $request->headers->get('x-request-id') ? mb_substr((string) $request->headers->get('x-request-id'), 0, 255) : null,
            'status_code' => $action === 'archive' ? 200 : 200,
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
            'metadata' => json_encode(['reason' => $reason], JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
    }
}

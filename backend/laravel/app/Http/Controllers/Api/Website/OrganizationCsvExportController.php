<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\StreamedResponse;
use ZipArchive;

final class OrganizationCsvExportController extends BaseApiController
{
    private const SCHEMA_VERSION = 'omni-360-export-v1';
    private const TABLES = [
        'contacts' => ['id','organization_id','prefix','first_name','middle_name','last_name','display_name','nickname','company','primary_phone','wa_phone','email','birthday','anniversary','contact_type','budget_range','address','city','notes','vip_starred','life_status','death_date','assigned_team_member_id','created_at','updated_at','deleted_at'],
        'names' => ['id','organization_id','name','created_at','updated_at'],
        'contact_name_parts' => ['id','organization_id','contact_id','name_id','part_type','position','created_at'],
        'pfre_crm_leads' => ['id','organization_id','name','phone','email','intent','locality','budget','stage','source','follow_up_at','follow_up_at_time','follow_up_notified_at','follow_up_notified_for','follow_up_notified_membership_id','notes','assigned_team_member_id','created_by','updated_by','created_at','updated_at','deleted_at'], 
        'projects' => ['id','organization_id','name','project_type','property_types','developer_name','project_status','project_rera_id','society_formed','society_name','default_building_name','road','locality','area_name','city','district','state','country','police_station','post_office','postal_code','landmark','full_address','latitude','longitude','land_area','land_area_unit','description','notes','taluka','village','created_at','updated_at'], 
        'properties' => ['id','organization_id','title','intent','bhk','property_type','property_category','project_id','building_id','floor_id','unit_configuration_id','locality','address','price_display','price_numeric','carpet_area','built_up_area','area_type','security_deposit_display','brokerage_display','bathrooms','floor','rera_id','featured','images','amenities','authority_name','authority_details','furnishing','rental_arrangement','is_deleted','deleted_at','created_at','updated_at','lift','pets_allowed','tenant_preference','toilet_type','facing','parking_2w','parking_4w','parking_type','gated_community','food_preference','rental_policy','plot_area','usable_area','mofa_area','builder_area','super_built_up_area','water_availability','water_frequency','water_timing','publication_status','published_at','published_by_user_id','unpublished_at','publication_updated_at','district','taluka','village','flat_number'], 
        'property_contact_links' => ['id','organization_id','property_id','contact_id','relationship_type','ownership_percentage','is_primary','valid_from','valid_to','verification_status','source_reference','notes','deleted_at','created_at','updated_at'],
        'project_buildings' => ['id','organization_id','project_id','parent_building_id','building_name','building_code','building_type','construction_status','total_floor_count','ground_floor_included','basement_levels','podium_levels','possession_date','possession_text','rera_registration_no','notes','verification_status','created_at','updated_at','archived_at','archived_by_user_id','archive_reason'], 
        'project_floors' => ['id','organization_id','building_id','floor_number','floor_label','floor_type','is_habitable','notes','created_at','archived_at','archived_by_user_id','archive_reason'], 
        'project_unit_configurations' => ['id','organization_id','project_id','building_id','floor_id','configuration_name','bedroom_count','carpet_area_min','carpet_area_max','area_unit','price_min','price_max','price_currency','availability_status','source_text','verification_status','notes','created_at','updated_at','configuration_code','series_label','room_layout','planned_unit_count','archived_at','archived_by_user_id','archive_reason'], 
        'property_timeline_events' => ['id','organization_id','property_id','event_type','title','description','occurred_at','source_type','source_id','visibility','created_by','created_at'],
        'contact_timeline_events' => ['id','organization_id','contact_id','event_type','title','description','occurred_at','source_type','source_id','visibility','created_by','created_at'],
        'pfre_crm_lead_activity' => ['id','organization_id','lead_id','event_type','description','created_at'],
        'website_audit_events' => ['id','organization_id','action_key','entity_type','entity_id','status_code','created_at'],
    ];

    public function download(Request $request): JsonResponse|StreamedResponse
    {
        $principal = $request->user();
        if ($principal === null || !method_exists($principal, 'hasRole')
            || (!$principal->hasRole('owner') && !$principal->hasRole('super_admin'))) {
            return $this->sendError('Only organization owners and super administrators can export organization data.', [], 403);
        }

        $scope = $request->query('scope', 'active');
        if (!is_string($scope) || !in_array($scope, ['active', 'all'], true)) {
            return $this->sendError('Scope must be active or all.', [], 422);
        }

        if (!class_exists(ZipArchive::class)) {
            return $this->sendError('ZIP export is unavailable on this server.', [], 503);
        }

        $context = $request->attributes->get('website_tenant', []);
        $organizationId = is_array($context) && is_string($context['organization_id'] ?? null)
            ? $context['organization_id'] : null;
        if ($organizationId === null) return $this->sendError('Authenticated organization context is required.', [], 403);

        $directory = sys_get_temp_dir().'/omni-export-'.bin2hex(random_bytes(12));
        if (!mkdir($directory, 0700, true) && !is_dir($directory)) {
            return $this->sendError('Unable to prepare export workspace.', [], 500);
        }
        $zipPath = $directory.'/omni-360-export.zip';
        $counts = [];
        $files = [];
        try {
            foreach (self::TABLES as $table => $allowedColumns) {
                if (!Schema::hasTable($table)) continue;
                $available = Schema::getColumnListing($table);
                $columns = array_values(array_intersect($allowedColumns, $available));
                if (!in_array('id', $columns, true) || !in_array('organization_id', $available, true)) continue;

                $csvPath = $directory.'/'.$table.'.csv';
                $handle = fopen($csvPath, 'wb');
                if ($handle === false) throw new \RuntimeException('Unable to create export CSV.');
                fputcsv($handle, $columns, ',', '"', '');
                $query = DB::table($table)->where('organization_id', $organizationId);
                if ($table === 'website_audit_events') {
                    $query->whereIn('entity_type', ['project','project_building','project_floor','project_unit_configuration','property']);
                }
                if (in_array($table, ['property_timeline_events','contact_timeline_events'], true)
                    && in_array('visibility', $available, true)) {
                    $query->where('visibility', 'internal');
                }
                if ($scope === 'active') {
                    if (in_array('deleted_at', $available, true)) $query->whereNull('deleted_at');
                    if (in_array('archived_at', $available, true)) $query->whereNull('archived_at');
                    if (in_array('is_deleted', $available, true)) $query->where('is_deleted', false);

                    if (in_array($table, ['contact_name_parts', 'contact_timeline_events'], true)) {
                        $contactKey = $table === 'contact_name_parts' ? 'contact_id' : 'contact_id';
                        $query->whereExists(function ($subquery) use ($contactKey, $table): void {
                            $subquery->selectRaw('1')->from('contacts as c')
                                ->whereColumn('c.id', $table.'.'.$contactKey)
                                ->whereColumn('c.organization_id', $table.'.organization_id')
                                ->whereNull('c.deleted_at');
                        });
                    }
                    if ($table === 'property_timeline_events') {
                        $query->whereExists(function ($subquery): void {
                            $subquery->selectRaw('1')->from('properties as p')
                                ->whereColumn('p.id', 'property_timeline_events.property_id')
                                ->whereColumn('p.organization_id', 'property_timeline_events.organization_id')
                                ->where('p.is_deleted', false)->whereNull('p.deleted_at');
                        });
                    }
                    if ($table === 'pfre_crm_lead_activity') {
                        $query->whereExists(function ($subquery): void {
                            $subquery->selectRaw('1')->from('pfre_crm_leads as l')
                                ->whereColumn('l.id', 'pfre_crm_lead_activity.lead_id')
                                ->whereColumn('l.organization_id', 'pfre_crm_lead_activity.organization_id')
                                ->whereNull('l.deleted_at');
                        });
                    }
                    if ($table === 'property_contact_links') {
                        $query->whereExists(function ($subquery): void {
                            $subquery->selectRaw('1')->from('properties as p')
                                ->whereColumn('p.id', 'property_contact_links.property_id')
                                ->whereColumn('p.organization_id', 'property_contact_links.organization_id')
                                ->where('p.is_deleted', false)->whereNull('p.deleted_at');
                        })->whereExists(function ($subquery): void {
                            $subquery->selectRaw('1')->from('contacts as c')
                                ->whereColumn('c.id', 'property_contact_links.contact_id')
                                ->whereColumn('c.organization_id', 'property_contact_links.organization_id')
                                ->whereNull('c.deleted_at');
                        });
                    }
                }
                $count = 0;
                $query->orderBy('id')->chunkById(500, function ($rows) use ($handle, $columns, &$count): void {
                    foreach ($rows as $row) {
                        $values = [];
                        foreach ($columns as $column) {
                            $value = $row->{$column} ?? null;
                            if (is_string($value) && preg_match('/^\s*[=+\-@]/u', $value) === 1) $value = "'".$value;
                            $values[] = $value;
                        }
                        fputcsv($handle, $values, ',', '"', '');
                        $count++;
                    }
                }, 'id');
                fclose($handle);
                $counts[$table] = $count;
                $files[] = $csvPath;
            }

            $manifest = [
                'schema_version' => self::SCHEMA_VERSION,
                'generated_at' => now()->toIso8601String(),
                'scope' => $scope,
                'organization_scope' => 'Authenticated organization only; organization identifier is not client supplied.',
                'files' => array_map(static fn (string $path): string => basename($path), $files),
                'row_counts' => $counts,
            ];
            file_put_contents($directory.'/manifest.json', json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));

            $zip = new ZipArchive();
            if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
                throw new \RuntimeException('Unable to create ZIP archive.');
            }
            foreach ($files as $file) $zip->addFile($file, basename($file));
            $zip->addFile($directory.'/manifest.json', 'manifest.json');
            $zip->close();

            if (Schema::hasTable('website_audit_events')) {
                DB::table('website_audit_events')->insert([
                    'organization_id' => $organizationId,
                    'user_id' => $context['user_id'] ?? null,
                    'membership_id' => $context['membership_id'] ?? null,
                    'action_key' => 'organization.export_downloaded',
                    'entity_type' => 'organization',
                    'entity_id' => $organizationId,
                    'http_method' => 'GET',
                    'request_path' => '/api/website/v1/export.zip',
                    'status_code' => 200,
                    'metadata' => json_encode(['scope' => $scope, 'row_counts' => $counts], JSON_THROW_ON_ERROR),
                    'created_at' => now(),
                ]);
            }

            return response()->streamDownload(static function () use ($zipPath, $directory): void {
                readfile($zipPath);
                foreach (glob($directory.'/*') ?: [] as $file) @unlink($file);
                @rmdir($directory);
            }, 'omni-360-export-'.now()->format('Ymd-His').'.zip', [
                'Content-Type' => 'application/zip',
                'Cache-Control' => 'private, no-store, max-age=0',
                'X-Content-Type-Options' => 'nosniff',
            ]);
        } catch (\Throwable $exception) {
            foreach (glob($directory.'/*') ?: [] as $file) @unlink($file);
            @rmdir($directory);
            report($exception);
            return $this->sendError('The organization export could not be completed.', [], 500);
        }
    }
}

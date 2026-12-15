<?php

declare(strict_types=1);

namespace App\Services\Shared;

use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

class AuditService
{
    /**
     * Persist a tenant-scoped audit event inside the current request transaction.
     * Request bodies and query strings are deliberately excluded to avoid storing
     * credentials, identity documents, contact details, or other sensitive data.
     */
    public function logWebsiteRequest(Request $request, Response $response): void
    {
        $context = $request->attributes->get('website_tenant');
        if (! is_array($context)) {
            return;
        }

        $organizationId = $context['organization_id'] ?? null;
        $userId = $context['user_id'] ?? null;
        $membershipId = $context['membership_id'] ?? null;

        if (! is_string($organizationId) || ! is_string($userId) || ! is_string($membershipId)) {
            throw new \RuntimeException('Authenticated tenant identity is required for audit logging.');
        }

        $route = $request->route();
        $routeName = is_object($route) && method_exists($route, 'getName')
            ? ($route->getName() ?: null)
            : null;
        $routeParameters = is_object($route) && method_exists($route, 'parameters')
            ? $route->parameters()
            : [];

        $entityType = match (true) {
            is_string($routeName) && str_contains($routeName, 'unit-configurations') => 'project_unit_configuration',
            is_string($routeName) && str_contains($routeName, 'floors') => 'project_floor',
            is_string($routeName) && str_contains($routeName, 'buildings') => 'project_building',
            is_string($routeName) && (str_contains($routeName, 'ownership') || str_contains($routeName, 'property-contact')) => 'property_contact_link',
            is_string($routeName) && str_contains($routeName, 'companies.') => 'company',
            default => 'http_request',
        };

        $entityId = null;
        if ($response instanceof JsonResponse) {
            $payload = $response->getData(true);
            $responseId = is_array($payload) && is_array($payload['data'] ?? null)
                ? ($payload['data']['id'] ?? null)
                : null;
            if (is_string($responseId) || is_int($responseId)) {
                $entityId = (string) $responseId;
            }
        }

        if ($entityId === null) {
            foreach (['configurationId', 'floorId', 'buildingId', 'linkId', 'companyId', 'propertyId', 'contactId', 'projectId'] as $key) {
                if (isset($routeParameters[$key]) && is_scalar($routeParameters[$key])) {
                    $entityId = (string) $routeParameters[$key];
                    break;
                }
            }
        }

        $requestId = $request->headers->get('x-request-id')
            ?: $request->headers->get('x-vercel-id');

        $metadata = [
            'route_name' => $routeName,
            'response_status' => $response->getStatusCode(),
        ];

        DB::table('website_audit_events')->insert([
            'organization_id' => $organizationId,
            'user_id' => $userId,
            'membership_id' => $membershipId,
            'action_key' => mb_substr(strtolower($request->method().':'.($routeName ?: $request->path())), 0, 160),
            'entity_type' => $entityType,
            'entity_id' => $entityId,
            'http_method' => strtoupper($request->method()),
            'request_path' => '/'.ltrim($request->path(), '/'),
            'request_id' => is_string($requestId) ? mb_substr($requestId, 0, 255) : null,
            'status_code' => $response->getStatusCode(),
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
            'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
    }
    /**
     * Compatibility path for legacy Laravel modules that still use numeric
     * audit_logs records. The canonical Neon schema does not include that
     * legacy table, so its absence must never break a business request.
     */
    public function log(
        string $action,
        string $entityType,
        $entityId,
        array $oldValues = [],
        array $newValues = [],
        ?int $userId = null
    ): void {
        if (! Schema::hasTable('audit_logs')) {
            Log::warning('Legacy audit event not persisted because audit_logs is unavailable.', [
                'action' => $action,
                'entity_type' => $entityType,
            ]);
            return;
        }

        $actualId = is_array($entityId) ? ($entityId['id'] ?? null) : $entityId;
        $actualId = is_numeric($actualId) ? (int) $actualId : null;

        DB::table('audit_logs')->insert([
            'user_id' => $userId,
            'event' => $action,
            'auditable_type' => $entityType,
            'auditable_id' => $actualId,
            'old_values' => $oldValues === [] ? null : json_encode($oldValues, JSON_THROW_ON_ERROR),
            'new_values' => $newValues === [] ? null : json_encode($newValues, JSON_THROW_ON_ERROR),
            'ip_address' => request()->ip(),
            'user_agent' => request()->userAgent(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

}

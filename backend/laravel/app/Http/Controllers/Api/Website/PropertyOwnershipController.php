<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Repositories\Neon\PropertyContactLinkRepository;
use App\Services\Shared\CacheService;
use App\Tenancy\TenantContext;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class PropertyOwnershipController extends BaseApiController
{
    public function forProperty(Request $request, string $propertyId, PropertyContactLinkRepository $links): JsonResponse
    {
        $data = $request->validate(['limit' => ['sometimes', 'integer', 'min:1', 'max:200']]);

        return $this->sendResponse(
            $links->forProperty($propertyId, (int) ($data['limit'] ?? 100)),
            'Property relationships retrieved.'
        );
    }

    public function forContact(Request $request, string $contactId, PropertyContactLinkRepository $links): JsonResponse
    {
        $data = $request->validate(['limit' => ['sometimes', 'integer', 'min:1', 'max:200']]);

        return $this->sendResponse(
            $links->forContact($contactId, (int) ($data['limit'] ?? 100)),
            'Contact property relationships retrieved.'
        );
    }

    public function export(Request $request, PropertyContactLinkRepository $links)
    {
        $data = $request->validate(['limit' => ['sometimes', 'integer', 'min:1', 'max:5000']]);
        $rows = $links->ownershipExportRows((int) ($data['limit'] ?? 5000));
        $generatedAt = now();

        $pdf = Pdf::loadView('reports.property-ownership-export', [
            'rows' => $rows,
            'generatedAt' => $generatedAt,
            'truncated' => $rows->count() >= (int) ($data['limit'] ?? 5000),
        ])->setPaper('a4', 'landscape');

        return $pdf->download('pfre-property-ownership-' . $generatedAt->format('Y-m-d-His') . '.pdf');
    }

    public function storeForProperty(Request $request, string $propertyId, PropertyContactLinkRepository $links, TenantContext $tenant, CacheService $cache): JsonResponse
    {
        $data = $request->validate([
            'contact_id' => ['required', 'string', 'max:255'],
            'relationship_type' => ['required', 'string', 'min:1', 'max:64'],
            'ownership_percentage' => ['sometimes', 'nullable', 'numeric', 'between:0,100'],
            'is_primary' => ['sometimes', 'boolean'],
            'valid_from' => ['sometimes', 'nullable', 'date'],
            'valid_to' => ['sometimes', 'nullable', 'date', 'after_or_equal:valid_from'],
            'verification_status' => ['sometimes', 'string', 'in:unverified,pending,verified,rejected'],
            'source_reference' => ['sometimes', 'nullable', 'string', 'max:255'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);

        try {
            $link = $links->create($data + ['property_id' => $propertyId]);
        } catch (AuthorizationException) {
            return $this->sendError('The selected property or contact is unavailable.', [], 404);
        } catch (InvalidArgumentException $exception) {
            return $this->sendError($exception->getMessage(), [], 422);
        }

        $this->invalidateOwnershipCaches($tenant->organizationId(), $cache);
        return $this->sendResponse($link, 'Property relationship created.', 201);
    }

    public function update(Request $request, int $linkId, PropertyContactLinkRepository $links, TenantContext $tenant, CacheService $cache): JsonResponse
    {
        $data = $request->validate([
            'relationship_type' => ['sometimes', 'string', 'min:1', 'max:64'],
            'ownership_percentage' => ['sometimes', 'nullable', 'numeric', 'between:0,100'],
            'is_primary' => ['sometimes', 'boolean'],
            'valid_from' => ['sometimes', 'nullable', 'date'],
            'valid_to' => ['sometimes', 'nullable', 'date', 'after_or_equal:valid_from'],
            'verification_status' => ['sometimes', 'string', 'in:unverified,pending,verified,rejected'],
            'source_reference' => ['sometimes', 'nullable', 'string', 'max:255'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);

        try {
            $link = $links->update($linkId, $data);
            $this->invalidateOwnershipCaches($tenant->organizationId(), $cache);
            return $this->sendResponse($link, 'Property relationship updated.');
        } catch (ModelNotFoundException) {
            return $this->sendError('Property relationship not found.', [], 404);
        } catch (InvalidArgumentException $exception) {
            return $this->sendError($exception->getMessage(), [], 422);
        }
    }

    private function invalidateOwnershipCaches(string $organizationId, CacheService $cache): void
    {
        DB::afterCommit(function () use ($organizationId, $cache): void {
            $cache->invalidateTenantGroup($organizationId, 'properties');
            $cache->invalidateTenantGroup($organizationId, 'contacts');
        });
    }

    public function destroy(int $linkId, PropertyContactLinkRepository $links, TenantContext $tenant, CacheService $cache): JsonResponse
    {
        try {
            $links->softDelete($linkId);
            $this->invalidateOwnershipCaches($tenant->organizationId(), $cache);
        } catch (ModelNotFoundException) {
            return $this->sendError('Property relationship not found.', [], 404);
        }

        return $this->sendResponse(null, 'Property relationship archived.');
    }
}

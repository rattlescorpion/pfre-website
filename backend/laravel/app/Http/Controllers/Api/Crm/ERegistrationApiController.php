<?php declare(strict_types=1);

namespace App\Http\Controllers\Api\Crm;

use App\Http\Controllers\Api\BaseApiController;
use App\Services\Crm\ERegistrationService;
use App\Http\Resources\Crm\ERegistrationResource;
use App\Http\Requests\Crm\StoreERegistrationRequest;
use App\Http\Requests\Crm\UpdateERegistrationRequest;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;

class ERegistrationApiController extends BaseApiController
{
    public function __construct(protected ERegistrationService $service) {}

    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()?->hasPermission('e-registrations.view'), 403);

        return $this->sendResponse(
            ERegistrationResource::collection($this->service->paginate(max(1, min(100, $request->integer('per_page', 25))))),
            'Registrations retrieved successfully.'
        );
    }

    public function store(StoreERegistrationRequest $request): JsonResponse
    {
        $record = $this->service->create($request->validated(), (int) $request->user()->getAuthIdentifier());

        return $this->sendResponse(
            new ERegistrationResource((object) $record),
            'Registration created successfully.',
            201
        );
    }

    public function update(UpdateERegistrationRequest $request, int $id): JsonResponse
    {
        $existing = $this->service->find($id);
        if (!$existing) {
            return $this->sendError('Registration not found.', [], 404);
        }

        $this->service->update($id, $request->validated(), (int) $request->user()->getAuthIdentifier());
        $updated = $this->service->find($id);

        return $this->sendResponse(
            new ERegistrationResource((object) ($updated ?? $existing)),
            'Registration record updated successfully.'
        );
    }

    public function verifyStatus(Request $request, int $id): JsonResponse
    {
        abort_unless($request->user()?->hasPermission('e-registrations.verify'), 403);

        $status = $this->service->checkVerificationStatus($id);
        if (($status['status'] ?? null) === 'not_found') {
            return $this->sendError('Registration not found.', [], 404);
        }

        return $this->sendResponse($status, 'Verification status retrieved.');
    }
}

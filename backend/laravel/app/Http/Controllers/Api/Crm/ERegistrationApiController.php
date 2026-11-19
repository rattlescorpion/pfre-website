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
        return $this->sendResponse(
            ERegistrationResource::collection($this->service->getAll()),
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

    public function verifyStatus(int $id): JsonResponse
    {
        $status = $this->service->checkVerificationStatus($id);
        if (($status['status'] ?? null) === 'not_found') {
            return $this->sendError('Registration not found.', [], 404);
        }

        return $this->sendResponse($status, 'Verification status retrieved.');
    }
}

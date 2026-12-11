<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Repositories\Neon\ContactRepository;
use App\Repositories\Neon\CrmLeadRepository;
use App\Repositories\Neon\ProjectBuildingRepository;
use App\Repositories\Neon\ProjectRepository;
use App\Repositories\Neon\ProjectUnitConfigurationRepository;
use App\Repositories\Neon\PropertyRepository;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class TenantReadController extends BaseApiController
{
    public function projects(Request $request, ProjectRepository $projects): JsonResponse
    {
        $limit = $this->validatedLimit($request);
        if ($limit instanceof JsonResponse) {
            return $limit;
        }

        return $this->sendResponse($projects->list($limit), 'Projects retrieved.');
    }

    public function project(string $projectId, ProjectRepository $projects): JsonResponse
    {
        $project = $projects->find($projectId);
        return $project === null
            ? $this->sendError('Project not found.', [], 404)
            : $this->sendResponse($project, 'Project retrieved.');
    }

    public function buildings(Request $request, string $projectId, ProjectRepository $projects): JsonResponse
    {
        $limit = $this->validatedLimit($request);
        if ($limit instanceof JsonResponse) {
            return $limit;
        }

        if ($projects->find($projectId) === null) {
            return $this->sendError('Project not found.', [], 404);
        }

        return $this->sendResponse($projects->buildings($projectId, $limit), 'Project buildings retrieved.');
    }

    public function floors(Request $request, int $buildingId, ProjectBuildingRepository $buildings): JsonResponse
    {
        $limit = $this->validatedLimit($request);
        if ($limit instanceof JsonResponse) {
            return $limit;
        }

        if ($buildings->find($buildingId) === null) {
            return $this->sendError('Building not found.', [], 404);
        }

        return $this->sendResponse($buildings->floors($buildingId, $limit), 'Building floors retrieved.');
    }

    public function unitConfigurations(
        Request $request,
        string $projectId,
        ProjectRepository $projects,
        ProjectUnitConfigurationRepository $configurations
    ): JsonResponse {
        $limit = $this->validatedLimit($request);
        if ($limit instanceof JsonResponse) {
            return $limit;
        }

        if ($projects->find($projectId) === null) {
            return $this->sendError('Project not found.', [], 404);
        }

        return $this->sendResponse(
            $configurations->forProject($projectId, $limit),
            'Project unit configurations retrieved.'
        );
    }

    public function properties(Request $request, PropertyRepository $properties): JsonResponse
    {
        $limit = $this->validatedLimit($request);
        if ($limit instanceof JsonResponse) {
            return $limit;
        }

        return $this->sendResponse($properties->list($limit), 'Properties retrieved.');
    }

    public function property(string $propertyId, PropertyRepository $properties): JsonResponse
    {
        $property = $properties->find($propertyId);
        return $property === null
            ? $this->sendError('Property not found.', [], 404)
            : $this->sendResponse($property, 'Property retrieved.');
    }

    public function contacts(Request $request, ContactRepository $contacts): JsonResponse
    {
        $limit = $this->validatedLimit($request);
        if ($limit instanceof JsonResponse) {
            return $limit;
        }

        return $this->sendResponse($contacts->list($limit), 'Contacts retrieved.');
    }

    public function contact(string $contactId, ContactRepository $contacts): JsonResponse
    {
        $contact = $contacts->find($contactId);
        return $contact === null
            ? $this->sendError('Contact not found.', [], 404)
            : $this->sendResponse($contact, 'Contact retrieved.');
    }

    public function contactTimeline(
        Request $request,
        string $contactId,
        ContactRepository $contacts
    ): JsonResponse {
        $limit = $this->validatedLimit($request);
        if ($limit instanceof JsonResponse) {
            return $limit;
        }

        if ($contacts->find($contactId) === null) {
            return $this->sendError('Contact not found.', [], 404);
        }

        return $this->sendResponse(
            $contacts->timeline($contactId, $limit),
            'Contact timeline retrieved.'
        );
    }

    public function leads(Request $request, CrmLeadRepository $leads): JsonResponse
    {
        $limit = $this->validatedLimit($request);
        if ($limit instanceof JsonResponse) {
            return $limit;
        }

        return $this->sendResponse($leads->list($limit), 'CRM leads retrieved.');
    }

    public function lead(string $leadId, CrmLeadRepository $leads): JsonResponse
    {
        $lead = $leads->find($leadId);
        return $lead === null
            ? $this->sendError('Lead not found.', [], 404)
            : $this->sendResponse($lead, 'CRM lead retrieved.');
    }

    public function leadActivity(
        Request $request,
        string $leadId,
        CrmLeadRepository $leads
    ): JsonResponse {
        $limit = $this->validatedLimit($request);
        if ($limit instanceof JsonResponse) {
            return $limit;
        }

        if ($leads->find($leadId) === null) {
            return $this->sendError('Lead not found.', [], 404);
        }

        return $this->sendResponse($leads->activity($leadId, $limit), 'Lead activity retrieved.');
    }

    private function validatedLimit(Request $request): int|JsonResponse
    {
        $raw = $request->query('limit', '50');
        if (!is_string($raw) && !is_int($raw)) {
            return $this->sendError('Limit must be an integer between 1 and 200.', [], 400);
        }

        $limit = filter_var((string) $raw, FILTER_VALIDATE_INT);
        if ($limit === false || $limit < 1 || $limit > 200) {
            return $this->sendError('Limit must be an integer between 1 and 200.', [], 400);
        }

        return $limit;
    }
}

<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Services\Companies\CompanyWriteService;
use App\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CompanyController extends BaseApiController
{
    public function store(Request $request, TenantContext $tenant, CompanyWriteService $companies): JsonResponse
    {
        $data = $request->validate([
            'legal_name' => ['required', 'string', 'max:255'],
            'trade_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'short_name' => ['sometimes', 'nullable', 'string', 'max:80'],
            'entity_type' => ['required', 'in:sole_proprietorship,partnership,llp,opc,private_limited,public_limited,section_8,trust,society,cooperative,huf,government,psu,ngo,association,other'],
            'business_status' => ['sometimes', 'in:active,inactive,dissolved,under_liquidation,unknown'],
            'incorporation_date' => ['sometimes', 'nullable', 'date'],
            'jurisdiction' => ['sometimes', 'nullable', 'string', 'max:120'],
            'website' => ['sometimes', 'nullable', 'url', 'max:255'],
            'industry_code' => ['sometimes', 'nullable', 'string', 'max:80'],
            'business_description' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'registered_address' => ['sometimes', 'array:line1,line2,locality,city,district,state,postal_code,country'],
            'registered_address.line1' => ['sometimes', 'nullable', 'string', 'max:255'],
            'registered_address.line2' => ['sometimes', 'nullable', 'string', 'max:255'],
            'registered_address.locality' => ['sometimes', 'nullable', 'string', 'max:160'],
            'registered_address.city' => ['sometimes', 'nullable', 'string', 'max:120'],
            'registered_address.district' => ['sometimes', 'nullable', 'string', 'max:120'],
            'registered_address.state' => ['sometimes', 'nullable', 'string', 'max:120'],
            'registered_address.postal_code' => ['sometimes', 'nullable', 'string', 'max:20'],
            'registered_address.country' => ['sometimes', 'nullable', 'string', 'max:120'],
            'confirm_duplicate' => ['sometimes', 'boolean'],
        ]);

        $result = $companies->create($tenant, $data, (bool) ($data['confirm_duplicate'] ?? false));
        if (!$result['created']) {
            return $this->sendError(
                'A company with the same legal name already exists. Review the matches before confirming a separate legal entity.',
                ['duplicate_candidates' => $result['duplicates']],
                409
            );
        }

        return $this->sendResponse($result['company'], 'Company created.', 201);
    }

    public function update(Request $request, string $companyId, TenantContext $tenant, CompanyWriteService $companies): JsonResponse
    {
        $data = $request->validate([
            'legal_name' => ['sometimes', 'required', 'string', 'max:255'],
            'trade_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'short_name' => ['sometimes', 'nullable', 'string', 'max:80'],
            'entity_type' => ['sometimes', 'in:sole_proprietorship,partnership,llp,opc,private_limited,public_limited,section_8,trust,society,cooperative,huf,government,psu,ngo,association,other'],
            'business_status' => ['sometimes', 'in:active,inactive,dissolved,under_liquidation,unknown'],
            'incorporation_date' => ['sometimes', 'nullable', 'date'],
            'jurisdiction' => ['sometimes', 'nullable', 'string', 'max:120'],
            'website' => ['sometimes', 'nullable', 'url', 'max:255'],
            'industry_code' => ['sometimes', 'nullable', 'string', 'max:80'],
            'business_description' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'registered_address' => ['sometimes', 'array:line1,line2,locality,city,district,state,postal_code,country'],
            'registered_address.line1' => ['sometimes', 'nullable', 'string', 'max:255'],
            'registered_address.line2' => ['sometimes', 'nullable', 'string', 'max:255'],
            'registered_address.locality' => ['sometimes', 'nullable', 'string', 'max:160'],
            'registered_address.city' => ['sometimes', 'nullable', 'string', 'max:120'],
            'registered_address.district' => ['sometimes', 'nullable', 'string', 'max:120'],
            'registered_address.state' => ['sometimes', 'nullable', 'string', 'max:120'],
            'registered_address.postal_code' => ['sometimes', 'nullable', 'string', 'max:20'],
            'registered_address.country' => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);

        if ($data === []) {
            return $this->sendError('At least one editable company field must be supplied.', [], 422);
        }

        $result = $companies->update($tenant, $companyId, $data);
        if ($result === null) {
            return $this->sendError('Company not found.', [], 404);
        }
        if (!$result['updated']) {
            return $this->sendError(
                'Another active company has the same legal name. Review the matches before changing this record.',
                ['duplicate_candidates' => $result['duplicates']],
                409
            );
        }

        return $this->sendResponse($result['company'], 'Company updated.');
    }
}

<?php declare(strict_types=1);

namespace App\Services\Crm;

use App\Services\BaseService;
use App\Repositories\Crm\ERegistrationRepository;

class ERegistrationService extends BaseService
{
    public function __construct(ERegistrationRepository $repo)
    {
        parent::__construct();
        $this->repository = $repo;
    }

    /**
     * Return a status summary without exposing the underlying KYC identifiers.
     */
    public function checkVerificationStatus(int $id): array
    {
        $registration = $this->repository->find($id);

        if (!$registration) {
            return ['status' => 'not_found', 'message' => 'Registration not found'];
        }

        $kycVerified = !empty($registration['pan_number']) && !empty($registration['aadhaar_number']);
        $documentsComplete = !empty($registration['scan_copy_path']);
        $verified = $kycVerified && $documentsComplete && ($registration['filing_status'] ?? null) === 'Approved';

        return [
            'id' => $registration['id'],
            'kyc_details_present' => $kycVerified,
            'document_copy_present' => $documentsComplete,
            'filing_status' => $registration['filing_status'] ?? 'Pending',
            'status' => $verified ? 'verified' : 'pending',
        ];
    }
}

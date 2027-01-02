<?php declare(strict_types=1);

namespace App\Services\Crm;

use App\Services\BaseService;
use App\Repositories\Crm\ERegistrationRepository;
use Illuminate\Support\Facades\Crypt;

class ERegistrationService extends BaseService
{
    public function __construct(ERegistrationRepository $repo)
    {
        parent::__construct();
        $this->repository = $repo;
    }

    public function paginate(int $perPage = 25)
    {
        return $this->repository->paginate($perPage);
    }

    public function create(array $data, ?int $userId = null): array
    {
        // Registration status is controlled by the approval workflow, never by create payloads.
        $data['filing_status'] = 'Pending';
        $data = $this->encryptIdentifiers($data);
        return parent::create($data, $userId);
    }

    public function update($id, array $data, ?int $userId = null): bool
    {
        $data = $this->encryptIdentifiers($data);
        return parent::update($id, $data, $userId);
    }

    private function encryptIdentifiers(array $data): array
    {
        foreach (['pan_number', 'aadhaar_number'] as $field) {
            if (isset($data[$field]) && $data[$field] !== '') {
                $data[$field] = Crypt::encryptString((string) $data[$field]);
            }
        }

        return $data;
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

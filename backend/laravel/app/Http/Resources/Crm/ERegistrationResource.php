<?php declare(strict_types=1);

namespace App\Http\Resources\Crm;

use Illuminate\Http\Resources\Json\JsonResource;

class ERegistrationResource extends JsonResource
{
    public function toArray($request): array
    {
        $hasKyc = !empty($this->pan_number) && !empty($this->aadhaar_number);

        return [
            'id' => $this->id,
            'property_id' => $this->property_id,
            'document_number' => $this->document_number,
            'party_one_name' => $this->party_one_name,
            'party_two_name' => $this->party_two_name,
            'execution_date' => $this->execution_date,
            'expiry_date' => $this->expiry_date,
            'agreement_value' => $this->agreement_value,
            'stamp_duty_paid' => $this->stamp_duty_paid,
            'registration_fee' => $this->registration_fee,
            'gst_amount' => $this->gst_amount,
            'filing_status' => $this->filing_status,
            'kyc_status' => $hasKyc ? 'Pending verification' : 'KYC details pending',
            'document_copy_present' => !empty($this->scan_copy_path),
            'created_at' => $this->created_at,
        ];
    }
}

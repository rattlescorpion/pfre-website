<?php declare(strict_types=1);

namespace App\Http\Requests\Crm;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class UpdateERegistrationRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        if (!$user || !$user->hasPermission('e-registrations.update')) {
            return false;
        }

        return !$this->exists('filing_status') || $user->hasPermission('e-registrations.approve');
    }

    public function rules(): array
    {
        $id = (int) $this->route('id');

        return [
            'property_id' => ['sometimes', 'required', 'integer', 'exists:properties,id'],
            'document_number' => ['sometimes', 'required', 'string', 'max:255', Rule::unique('e_registrations', 'document_number')->ignore($id)],
            'party_one_name' => ['sometimes', 'required', 'string', 'max:255'],
            'party_two_name' => ['sometimes', 'required', 'string', 'max:255'],
            'execution_date' => ['sometimes', 'required', 'date'],
            'expiry_date' => ['sometimes', 'nullable', 'date'],
            'agreement_value' => ['sometimes', 'required', 'numeric', 'min:0'],
            'stamp_duty_paid' => ['sometimes', 'required', 'numeric', 'min:0'],
            'registration_fee' => ['sometimes', 'required', 'numeric', 'min:0'],
            'gst_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'filing_status' => ['sometimes', 'required', 'string', 'in:Pending,Submitted,Approved,Rejected'],
            'pan_number' => ['sometimes', 'nullable', 'string', 'max:10', 'regex:/^[A-Z]{5}[0-9]{4}[A-Z]$/'],
            'aadhaar_number' => ['sometimes', 'nullable', 'string', 'max:12', 'regex:/^[0-9]{12}$/'],
        ];
    }
}

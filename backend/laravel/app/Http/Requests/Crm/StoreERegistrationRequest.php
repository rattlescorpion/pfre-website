<?php declare(strict_types=1);

namespace App\Http\Requests\Crm;

use Illuminate\Foundation\Http\FormRequest;

final class StoreERegistrationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->hasPermission('e-registrations.create') ?? false;
    }

    public function rules(): array
    {
        return [
            'property_id' => ['required', 'integer', 'exists:properties,id'],
            'document_number' => ['required', 'string', 'max:255', 'unique:e_registrations,document_number'],
            'party_one_name' => ['required', 'string', 'max:255'],
            'party_two_name' => ['required', 'string', 'max:255'],
            'execution_date' => ['required', 'date'],
            'expiry_date' => ['nullable', 'date', 'after_or_equal:execution_date'],
            'agreement_value' => ['required', 'numeric', 'min:0'],
            'stamp_duty_paid' => ['required', 'numeric', 'min:0'],
            'registration_fee' => ['required', 'numeric', 'min:0'],
            'gst_amount' => ['nullable', 'numeric', 'min:0'],
            'scan_copy_path' => ['nullable', 'string', 'max:2048'],
            'filing_status' => ['required', 'string', 'in:Pending,Submitted,Approved,Rejected'],
            'pan_number' => ['nullable', 'string', 'max:10', 'regex:/^[A-Z]{5}[0-9]{4}[A-Z]$/'],
            'aadhaar_number' => ['nullable', 'string', 'max:12', 'regex:/^[0-9]{12}$/'],
        ];
    }
}

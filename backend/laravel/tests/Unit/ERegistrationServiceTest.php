<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Repositories\Crm\ERegistrationRepository;
use App\Services\Crm\ERegistrationService;
use App\Http\Resources\Crm\ERegistrationResource;
use App\Services\Shared\AuditService;
use Illuminate\Support\Facades\Crypt;
use Mockery;
use Tests\TestCase;

class ERegistrationServiceTest extends TestCase
{
    public function test_verification_is_pending_until_kyc_documents_and_filing_are_complete(): void
    {
        $repository = Mockery::mock(ERegistrationRepository::class);
        $repository->shouldReceive('find')->once()->with(7)->andReturn([
            'id' => 7,
            'pan_number' => 'ABCDE1234F',
            'aadhaar_number' => '123456789012',
            'scan_copy_path' => 'registrations/7/agreement.pdf',
            'filing_status' => 'Submitted',
        ]);

        $service = new ERegistrationService($repository);

        $this->assertSame([
            'id' => 7,
            'kyc_details_present' => true,
            'document_copy_present' => true,
            'filing_status' => 'Submitted',
            'status' => 'pending',
        ], $service->checkVerificationStatus(7));
    }

    public function test_verification_is_complete_only_after_approved_filing(): void
    {
        $repository = Mockery::mock(ERegistrationRepository::class);
        $repository->shouldReceive('find')->once()->with(8)->andReturn([
            'id' => 8,
            'pan_number' => 'ABCDE1234F',
            'aadhaar_number' => '123456789012',
            'scan_copy_path' => 'registrations/8/agreement.pdf',
            'filing_status' => 'Approved',
        ]);

        $service = new ERegistrationService($repository);

        $this->assertSame('verified', $service->checkVerificationStatus(8)['status']);
    }

    public function test_missing_registration_returns_not_found_status(): void
    {
        $repository = Mockery::mock(ERegistrationRepository::class);
        $repository->shouldReceive('find')->once()->with(999)->andReturn(null);

        $service = new ERegistrationService($repository);

        $this->assertSame('not_found', $service->checkVerificationStatus(999)['status']);
    }

    public function test_create_encrypts_pan_and_aadhaar_before_persistence(): void
    {
        $audit = Mockery::mock(AuditService::class);
        $audit->shouldReceive('log')->once();
        $this->app->instance(AuditService::class, $audit);

        $repository = Mockery::mock(ERegistrationRepository::class);
        $repository->shouldReceive('getTable')->once()->andReturn('e_registrations');
        $repository->shouldReceive('create')->once()->with(Mockery::on(function (array $data): bool {
            return Crypt::decryptString($data['pan_number']) === 'ABCDE1234F'
                && Crypt::decryptString($data['aadhaar_number']) === '123456789012'
                && ($data['filing_status'] ?? null) === 'Pending';
        }))->andReturn([
            'id' => 11,
            'pan_number' => 'encrypted-pan',
            'aadhaar_number' => 'encrypted-aadhaar',
        ]);

        $service = new ERegistrationService($repository);
        $result = $service->create([
            'pan_number' => 'ABCDE1234F',
            'aadhaar_number' => '123456789012',
            'filing_status' => 'Approved',
        ], 5);

        $this->assertSame('encrypted-pan', $result['pan_number']);
        $this->assertSame('encrypted-aadhaar', $result['aadhaar_number']);
    }


    public function test_registration_resource_never_exposes_raw_kyc_identifiers_or_internal_file_path(): void
    {
        $resource = new ERegistrationResource((object) [
            'id' => 15,
            'property_id' => 4,
            'document_number' => 'SRO-2026-15',
            'party_one_name' => 'Seller Example',
            'party_two_name' => 'Buyer Example',
            'execution_date' => '2026-11-19',
            'expiry_date' => null,
            'agreement_value' => '5000000.00',
            'stamp_duty_paid' => '250000.00',
            'registration_fee' => '30000.00',
            'gst_amount' => '0.00',
            'created_at' => now(),
            'pan_number' => Crypt::encryptString('ABCDE1234F'),
            'aadhaar_number' => Crypt::encryptString('123456789012'),
            'scan_copy_path' => 'private/registrations/15/agreement.pdf',
            'filing_status' => 'Submitted',
        ]);

        $data = $resource->resolve();

        $this->assertArrayNotHasKey('pan_number', $data);
        $this->assertArrayNotHasKey('aadhaar_number', $data);
        $this->assertArrayNotHasKey('scan_copy_path', $data);
        $this->assertTrue($data['document_copy_present']);
        $this->assertSame('Pending verification', $data['kyc_status']);
    }

}

<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Repositories\Crm\ERegistrationRepository;
use App\Services\Crm\ERegistrationService;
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
}

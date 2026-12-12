<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Http\Controllers\Api\Website\LeaveLicenseController;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class LeaveLicensePortalVersionTest extends TestCase
{
    #[DataProvider('portalDistricts')]
    public function test_portal_version_is_selected_for_supported_district_aliases(string $district, string $expected): void
    {
        $controller = new LeaveLicenseController();
        $method = new ReflectionMethod($controller, 'igrPortalVersion');
        $method->setAccessible(true);

        self::assertSame($expected, $method->invoke($controller, $district));
    }

    public function test_agreement_location_snapshot_uses_parent_project_values_and_routes_portal(): void
    {
        $controller = new LeaveLicenseController();
        $method = new ReflectionMethod($controller, 'projectLocationSnapshot');
        $method->setAccessible(true);

        self::assertSame([
            'property_district' => 'Pune',
            'igr_portal_version' => '2.0',
            'village_name' => 'Baner',
            'taluka_name' => 'Haveli',
        ], $method->invoke($controller, (object) [
            'district' => 'Pune',
            'village' => 'Baner',
            'taluka' => 'Haveli',
        ]));
    }

    public function test_agreement_location_snapshot_requires_parent_project_district(): void
    {
        $controller = new LeaveLicenseController();
        $method = new ReflectionMethod($controller, 'projectLocationSnapshot');
        $method->setAccessible(true);

        self::assertNull($method->invoke($controller, (object) [
            'district' => null,
            'village' => 'Baner',
            'taluka' => 'Haveli',
        ]));
    }

    public function test_payment_amounts_are_compared_in_minor_currency_units(): void
    {
        $controller = new LeaveLicenseController();
        $method = new ReflectionMethod($controller, 'moneyToCents');
        $method->setAccessible(true);

        self::assertSame(525000, $method->invoke($controller, '5250.00'));
        self::assertSame(525025, $method->invoke($controller, '5250.25'));
        self::assertSame(1, $method->invoke($controller, '0.01'));
        self::assertSame(0, $method->invoke($controller, '0'));
    }

    public function test_payment_confirmation_requires_assessed_charges_and_full_paid_coverage(): void
    {
        $controller = new LeaveLicenseController();
        $method = new ReflectionMethod($controller, 'paymentCoverageError');
        $method->setAccessible(true);
        $agreement = (object) ['stamp_duty_amount' => '5250.00', 'registration_fee' => '1000.00'];

        self::assertStringContainsString('cover the recorded agreement amount', $method->invoke($controller, $agreement, [
            'stamp_duty' => '5249.99',
            'registration_fee' => '1000.00',
        ]));
        self::assertNull($method->invoke($controller, $agreement, [
            'stamp_duty' => '5250.00',
            'registration_fee' => '1000.00',
        ]));
    }

    public function test_payment_confirmation_requires_both_assessed_charge_amounts(): void
    {
        $controller = new LeaveLicenseController();
        $method = new ReflectionMethod($controller, 'paymentCoverageError');
        $method->setAccessible(true);

        self::assertStringContainsString('Record the assessed stamp duty', $method->invoke(
            $controller,
            (object) ['stamp_duty_amount' => null, 'registration_fee' => '1000.00'],
            ['registration_fee' => '1000.00']
        ));
    }

    public function test_payment_refund_is_blocked_after_agreement_payment_confirmation(): void
    {
        $controller = new LeaveLicenseController();
        $method = new ReflectionMethod($controller, 'paymentRefundBlocked');
        $method->setAccessible(true);

        self::assertTrue($method->invoke($controller, 'payment_confirmed'));
        self::assertTrue($method->invoke($controller, 'successfully_registered'));
        self::assertFalse($method->invoke($controller, 'awaiting_payment'));
        self::assertFalse($method->invoke($controller, 'draft_reviewed'));
    }

    public static function portalDistricts(): array
    {
        return [
            'Mumbai City' => ['Mumbai City', '2.0'],
            'Mumbai Suburban' => ['Mumbai Suburban', '2.0'],
            'Pune' => ['Pune', '2.0'],
            'Pune District' => ['Pune District', '2.0'],
            'trimmed case-insensitive Pune District' => ['  pune district  ', '2.0'],
            'Thane remains on legacy portal' => ['Thane', '1.9'],
        ];
    }
}

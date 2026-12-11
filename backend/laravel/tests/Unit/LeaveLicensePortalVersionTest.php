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

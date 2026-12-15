<?php

declare(strict_types=1);

namespace Tests\Feature;

use Tests\TestCase;

final class CompanyWriteApiRouteTest extends TestCase
{
    public function test_company_write_routes_use_dedicated_permissions_and_uuid_constraints(): void
    {
        $routes = collect(app('router')->getRoutes());

        $create = $routes->first(fn ($route) => $route->uri() === 'api/website/v1/companies' && in_array('POST', $route->methods(), true));
        $update = $routes->first(fn ($route) => $route->uri() === 'api/website/v1/companies/{companyId}' && in_array('PATCH', $route->methods(), true));

        $this->assertNotNull($create);
        $this->assertNotNull($update);
        $this->assertContains('website.permission:companies.create', $create->gatherMiddleware());
        $this->assertContains('website.permission:companies.update', $update->gatherMiddleware());
        $this->assertNotEmpty($update->wheres['companyId'] ?? null);
    }
}

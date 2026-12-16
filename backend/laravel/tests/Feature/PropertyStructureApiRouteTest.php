<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

final class PropertyStructureApiRouteTest extends TestCase
{
    public function test_property_structure_update_requires_sales_management_and_tenant_context(): void
    {
        $route = Route::getRoutes()->getByName('api.website.properties.structure.update');

        $this->assertNotNull($route);
        $this->assertContains('PATCH', $route->methods());
        $this->assertContains('website.permission:sales.manage', $route->gatherMiddleware());
        $this->assertContains('website.tenant', $route->gatherMiddleware());
        $this->assertNotContains('auth:sanctum', $route->gatherMiddleware());
    }
}

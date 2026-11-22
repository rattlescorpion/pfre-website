<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

final class PropertyOwnershipApiRouteTest extends TestCase
{
    public function test_ownership_read_routes_require_sales_and_contacts_view_permissions(): void
    {
        $propertyRoute = Route::getRoutes()->getByName('api.website.ownership.property.index');
        $contactRoute = Route::getRoutes()->getByName('api.website.ownership.contact.index');

        $this->assertNotNull($propertyRoute);
        $this->assertNotNull($contactRoute);
        $this->assertContains('GET', $propertyRoute->methods());
        $this->assertContains('website.permission:sales.view', $propertyRoute->gatherMiddleware());
        $this->assertContains('website.permission:contacts.view', $propertyRoute->gatherMiddleware());
        $this->assertContains('website.permission:sales.view', $contactRoute->gatherMiddleware());
        $this->assertContains('website.permission:contacts.view', $contactRoute->gatherMiddleware());
    }

    public function test_ownership_mutations_require_both_management_permissions(): void
    {
        $create = Route::getRoutes()->getByName('api.website.ownership.store');
        $update = Route::getRoutes()->getByName('api.website.ownership.update');
        $delete = Route::getRoutes()->getByName('api.website.ownership.destroy');

        foreach ([$create, $update, $delete] as $route) {
            $this->assertNotNull($route);
            $middleware = $route->gatherMiddleware();
            $this->assertContains('website.permission:sales.manage', $middleware);
            $this->assertContains('website.permission:contacts.manage', $middleware);
            $this->assertContains('website.tenant', $middleware);
        }

        $this->assertContains('POST', $create->methods());
        $this->assertContains('PATCH', $update->methods());
        $this->assertContains('DELETE', $delete->methods());
    }

    public function test_ownership_pdf_export_requires_sales_and_contacts_view_permissions(): void
    {
        $route = Route::getRoutes()->getByName('api.website.ownership.export');

        $this->assertNotNull($route);
        $this->assertContains('GET', $route->methods());
        $this->assertContains('website.tenant', $route->gatherMiddleware());
        $this->assertContains('website.permission:sales.view', $route->gatherMiddleware());
        $this->assertContains('website.permission:contacts.view', $route->gatherMiddleware());
    }

    public function test_ownership_write_routes_do_not_use_the_legacy_sanctum_identity(): void
    {
        $route = Route::getRoutes()->getByName('api.website.ownership.store');

        $this->assertNotNull($route);
        $this->assertNotContains('auth:sanctum', $route->gatherMiddleware());
    }
}

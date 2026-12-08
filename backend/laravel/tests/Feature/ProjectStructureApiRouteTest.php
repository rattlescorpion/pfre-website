<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

final class ProjectStructureApiRouteTest extends TestCase
{
    public function test_project_structure_write_routes_require_project_management_permission_and_tenant_context(): void
    {
        $routes = [
            ['POST', 'api.website.projects.buildings.store'],
            ['PATCH', 'api.website.buildings.update'],
            ['POST', 'api.website.buildings.floors.store'],
            ['PATCH', 'api.website.floors.update'],
            ['POST', 'api.website.projects.unit-configurations.store'],
            ['PATCH', 'api.website.unit-configurations.update'],
        ];

        foreach ($routes as [$method, $name]) {
            $route = Route::getRoutes()->getByName($name);
            $this->assertNotNull($route, "Missing named route {$name}");
            $this->assertContains($method, $route->methods());
            $middleware = $route->gatherMiddleware();
            $this->assertContains('website.tenant', $middleware);
            $this->assertContains('website.permission:real_estate_projects.manage', $middleware);
            $this->assertNotContains('auth:sanctum', $middleware);
        }
    }

    public function test_project_structure_reads_remain_permission_gated(): void
    {
        $route = Route::getRoutes()->match(\Illuminate\Http\Request::create('/api/website/v1/projects', 'GET'));
        $this->assertContains('website.tenant', $route->gatherMiddleware());
        $this->assertContains('website.permission:real_estate_projects.view', $route->gatherMiddleware());

        $summary = Route::getRoutes()->getByName('api.website.projects.inventory-summary');
        $this->assertNotNull($summary, 'Missing project inventory summary route');
        $this->assertContains('GET', $summary->methods());
        $this->assertContains('website.tenant', $summary->gatherMiddleware());
        $this->assertContains('website.permission:real_estate_projects.view', $summary->gatherMiddleware());
    }
}

<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

final class ProjectPhaseApiRouteTest extends TestCase
{
    public function test_phase_reads_and_writes_are_tenant_and_permission_scoped(): void
    {
        $routes = [
            ['GET', 'api.website.projects.phases.index', 'website.permission:real_estate_projects.view'],
            ['POST', 'api.website.projects.phases.store', 'website.permission:real_estate_projects.manage'],
            ['POST', 'api.website.project-phases.approvals.store', 'website.permission:real_estate_projects.manage'],
            ['POST', 'api.website.project-phases.professionals.store', 'website.permission:real_estate_projects.manage'],
        ];
        foreach ($routes as [$method, $name, $permission]) {
            $route = Route::getRoutes()->getByName($name);
            $this->assertNotNull($route, "Missing route {$name}");
            $this->assertContains($method, $route->methods());
            $middleware = $route->gatherMiddleware();
            $this->assertContains('website.tenant', $middleware);
            $this->assertContains($permission, $middleware);
            $this->assertNotContains('auth:sanctum', $middleware);
        }
    }
}

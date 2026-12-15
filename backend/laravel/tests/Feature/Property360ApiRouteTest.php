<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

final class Property360ApiRouteTest extends TestCase
{
    public function test_property_360_routes_require_tenant_and_sales_permissions():void
    {
        $routes=[
            ['GET','api.website.properties.360.index','website.permission:sales.view'],
            ['GET','api.website.properties.360.show','website.permission:sales.view'],
            ['POST','api.website.properties.measurements.store','website.permission:sales.manage'],
            ['POST','api.website.properties.timeline.store','website.permission:sales.manage'],
        ];
        foreach($routes as [$method,$name,$permission]){
            $route=Route::getRoutes()->getByName($name);$this->assertNotNull($route);
            $this->assertContains($method,$route->methods());$middleware=$route->gatherMiddleware();
            $this->assertContains('website.tenant',$middleware);$this->assertContains($permission,$middleware);
            $this->assertNotContains('auth:sanctum',$middleware);
        }
    }
}

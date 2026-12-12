<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

final class LeaveLicenseDocumentRouteTest extends TestCase
{
    public function test_private_document_routes_are_tenant_and_permission_scoped(): void
    {
        $routes = [
            ['POST', 'api.website.leave-license.documents.store', ['website.permission:crm.view', 'website.permission:crm.create']],
            ['GET', 'api.website.leave-license.documents.download', ['website.permission:crm.view']],
            ['DELETE', 'api.website.leave-license.documents.delete', ['website.permission:crm.view', 'website.permission:crm.update']],
        ];

        foreach ($routes as [$method, $name, $permissions]) {
            $route = Route::getRoutes()->getByName($name);
            $this->assertNotNull($route, "Missing named route {$name}");
            $this->assertContains($method, $route->methods());
            $middleware = $route->gatherMiddleware();
            $this->assertContains('website.tenant', $middleware);
            foreach ($permissions as $permission) {
                $this->assertContains($permission, $middleware);
            }
            $this->assertNotContains('auth:sanctum', $middleware);
        }
    }

    public function test_leave_license_private_disk_is_not_publicly_linked(): void
    {
        $disk = config('filesystems.disks.leave_license_private');

        $this->assertSame('private', $disk['visibility']);
        $this->assertNull($disk['url'] ?? null);
        $this->assertFalse(str_starts_with($disk['root'], public_path()));
    }

    public function test_identity_supporting_documents_are_excluded_from_general_crm_access(): void
    {
        $controller = file_get_contents(app_path('Http/Controllers/Api/Website/LeaveLicenseController.php'));

        $this->assertStringContainsString("->where('document_type', '<>', 'identity_supporting')", $controller);
        $this->assertStringContainsString("->where('document_type', '<>', 'identity_supporting')", $controller);
        $this->assertStringNotContainsString("'police_intimation','identity_supporting','other'", $controller);
    }
}

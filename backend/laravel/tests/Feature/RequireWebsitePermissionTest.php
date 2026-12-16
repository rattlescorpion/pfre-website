<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Auth\WebsiteTenantPrincipal;
use App\Http\Middleware\RequireWebsitePermission;
use Illuminate\Http\Request;
use Tests\TestCase;

class RequireWebsitePermissionTest extends TestCase
{
    public function test_missing_website_principal_is_rejected(): void
    {
        $request = Request::create('/api/website/v1/contacts', 'GET');
        $response = (new RequireWebsitePermission())->handle(
            $request,
            fn () => response()->json(['ok' => true]),
            'contacts.view'
        );

        $this->assertSame(401, $response->getStatusCode());
    }

    public function test_missing_permission_is_rejected(): void
    {
        $request = Request::create('/api/website/v1/contacts', 'GET');
        $request->setUserResolver(fn () => new WebsiteTenantPrincipal(
            ['id' => 'user-a', 'organization_id' => '11111111-1111-4111-8111-111111111111'],
            ['staff'],
            ['crm.view']
        ));

        $response = (new RequireWebsitePermission())->handle(
            $request,
            fn () => response()->json(['ok' => true]),
            'contacts.view'
        );

        $this->assertSame(403, $response->getStatusCode());
        $this->assertStringContainsString('PERMISSION_DENIED', (string) $response->getContent());
    }

    public function test_granted_permission_allows_request(): void
    {
        $request = Request::create('/api/website/v1/contacts', 'GET');
        $request->setUserResolver(fn () => new WebsiteTenantPrincipal(
            ['id' => 'user-a', 'organization_id' => '11111111-1111-4111-8111-111111111111'],
            ['owner'],
            ['contacts.view']
        ));

        $response = (new RequireWebsitePermission())->handle(
            $request,
            fn () => response()->json(['ok' => true]),
            'contacts.view'
        );

        $this->assertSame(200, $response->getStatusCode());
    }
}

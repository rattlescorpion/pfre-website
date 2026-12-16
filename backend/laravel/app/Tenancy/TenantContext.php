<?php

declare(strict_types=1);

namespace App\Tenancy;

use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class TenantContext
{
    private string $organizationId;

    public function __construct(Request $request)
    {
        $context = $request->attributes->get('website_tenant');
        $organizationId = is_array($context) ? ($context['organization_id'] ?? null) : null;

        if (!is_string($organizationId) || !Str::isUuid($organizationId)) {
            throw new AuthorizationException('An authenticated organization context is required.');
        }

        $this->organizationId = $organizationId;
    }

    public function organizationId(): string
    {
        return $this->organizationId;
    }
}

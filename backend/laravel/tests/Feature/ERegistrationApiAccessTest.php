<?php

declare(strict_types=1);

namespace Tests\Feature;

use Tests\TestCase;

class ERegistrationApiAccessTest extends TestCase
{
    public function test_e_registration_api_requires_sanctum_authentication(): void
    {
        $this->getJson('/api/v1/crm/registrations')->assertUnauthorized();
    }
}

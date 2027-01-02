<?php

namespace Tests\Feature;

use Tests\TestCase;

class ExampleTest extends TestCase
{
    public function test_the_application_returns_a_successful_response(): void
    {
        // Vite assets are built in the deployment pipeline; feature tests exercise the rendered response.
        $this->withoutVite();

        $response = $this->get('/');

        $response
            ->assertOk()
            ->assertSee('PFRE Operations')
            ->assertSee('Your property business, connected.')
            ->assertSee(route('login'));
    }
}

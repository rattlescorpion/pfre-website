<?php

declare(strict_types=1);

use App\Http\Controllers\Api\Crm\ERegistrationApiController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\Website\TenantReadController;

/*
|--------------------------------------------------------------------------
| PFRE-Omni API Routes - Version 1
|--------------------------------------------------------------------------
|
| e-Registration endpoints retain their existing Sanctum authentication.
| The separate website-session group below exposes tenant-scoped GET-only
| reads through the shared PFRE session and organization permission adapter.
| CRM/inventory write endpoints remain unregistered.
|
*/

Route::prefix('v1')
    ->middleware(['auth:sanctum', 'throttle:api'])
    ->group(function () {
        Route::get('/user', fn (Request $request) => $request->user())->name('api.v1.user');

        Route::get('/crm/registrations', [ERegistrationApiController::class, 'index'])
            ->name('api.v1.crm.registrations.index');
        Route::post('/crm/registrations', [ERegistrationApiController::class, 'store'])
            ->name('api.v1.crm.registrations.store');
        Route::put('/crm/registrations/{id}', [ERegistrationApiController::class, 'update'])
            ->name('api.v1.crm.registrations.update');
        Route::patch('/crm/registrations/{id}', [ERegistrationApiController::class, 'update']);
        Route::get('/crm/registrations/{id}/verification', [ERegistrationApiController::class, 'verifyStatus'])
            ->name('api.v1.crm.registrations.verification');
    });


/*
 * Separate signed-website-session API. These routes intentionally do not use
 * auth:sanctum or the imported Laravel users table. All endpoints are read-only.
 */
Route::prefix('website/v1')
    ->middleware(['website.tenant', 'throttle:api'])
    ->group(function () {
        Route::middleware('website.permission:real_estate_projects.view')->group(function () {
            Route::get('/projects', [TenantReadController::class, 'projects']);
            Route::get('/projects/{projectId}', [TenantReadController::class, 'project']);
            Route::get('/projects/{projectId}/buildings', [TenantReadController::class, 'buildings']);
            Route::get('/buildings/{buildingId}/floors', [TenantReadController::class, 'floors'])->whereNumber('buildingId');
            Route::get('/projects/{projectId}/unit-configurations', [TenantReadController::class, 'unitConfigurations']);
        });

        Route::middleware('website.permission:sales.view')->group(function () {
            Route::get('/properties', [TenantReadController::class, 'properties']);
            Route::get('/properties/{propertyId}', [TenantReadController::class, 'property']);
        });

        Route::middleware('website.permission:contacts.view')->group(function () {
            Route::get('/contacts', [TenantReadController::class, 'contacts']);
            Route::get('/contacts/{contactId}', [TenantReadController::class, 'contact']);
        });

        Route::middleware('website.permission:crm.view')->group(function () {
            Route::get('/crm/leads', [TenantReadController::class, 'leads']);
            Route::get('/crm/leads/{leadId}', [TenantReadController::class, 'lead']);
            Route::get('/crm/leads/{leadId}/activity', [TenantReadController::class, 'leadActivity']);
        });
    });

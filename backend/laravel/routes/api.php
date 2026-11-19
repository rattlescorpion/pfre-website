<?php

declare(strict_types=1);

use App\Http\Controllers\Api\Crm\ERegistrationApiController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| PFRE-Omni API Routes - Version 1
|--------------------------------------------------------------------------
|
| Only the e-Registration controller currently exists in this import.
| Other CRM, inventory, finance and HRMS endpoints stay unregistered until
| their controllers, policies and feature tests are implemented.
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

<?php

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\LeadController;
use App\Http\Controllers\PropertyController;
use App\Http\Controllers\Hrms\EmployeeController;

/*
|--------------------------------------------------------------------------
| PFRE-Omni Platform Web Routes
|--------------------------------------------------------------------------
|
| Register only implemented actions. Unfinished modules must not be
| represented by placeholder endpoints.
|
*/

Route::get('/healthz', static fn () => response()->json(['status' => 'ok']))->name('healthz');

Route::get('/healthz/database', static function () {
    try {
        DB::select('select 1');

        return response()->json(['status' => 'ok', 'database' => 'connected']);
    } catch (\Throwable) {
        return response()->json(['status' => 'error', 'database' => 'unavailable'], 503);
    }
})->name('healthz.database');

Route::view('/', 'welcome')->name('home');

Route::middleware('guest')->group(function () {
    Route::get('/login', [LoginController::class, 'create'])->name('login');
    Route::post('/login', [LoginController::class, 'store'])->middleware('throttle:5,1')->name('login.store');
});

Route::post('/logout', [LoginController::class, 'destroy'])
    ->middleware('auth')
    ->name('logout');

Route::middleware(ResolveWebsiteTenant::class)->group(function () {
    Route::get('/dashboard', [DashboardController::class, 'index'])->name('dashboard');

    Route::prefix('crm')->name('crm.')->group(function () {
        Route::resource('leads', LeadController::class)->only(['create', 'store']);
    });

    Route::prefix('inventory')->name('inventory.')->group(function () {
        Route::resource('properties', PropertyController::class)->only(['index', 'create', 'store']);
    });

    Route::prefix('hr')->name('hr.')->group(function () {
        Route::resource('employees', EmployeeController::class)->only(['index']);
    });
});

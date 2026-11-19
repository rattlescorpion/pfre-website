<?php

use Illuminate\\Support\\Facades\\Route;
use App\\Http\\Controllers\\DashboardController;
use App\\Http\\Controllers\\LeadController;
use App\\Http\\Controllers\\PropertyController;
use App\\Http\\Controllers\\Crm\\TaskController;
use App\\Http\\Controllers\\Hrms\\EmployeeController;
use App\\Http\\Controllers\\Inventory\\InventoryController;

/*
|--------------------------------------------------------------------------
| PFRE-Omni Platform Web Routes
|--------------------------------------------------------------------------
|
| Only register actions that have an implementation in this import.
| Do not expose unfinished module routes or placeholder controllers.
|
*/

Route::view('/', 'welcome')->name('home');

Route::middleware(['auth', 'verified'])->group(function () {
    Route::get('/dashboard', [DashboardController::class, 'index'])->name('dashboard');

    Route::prefix('crm')->name('crm.')->group(function () {
        Route::resource('leads', LeadController::class)->only(['create', 'store']);
        Route::resource('tasks', TaskController::class)->only(['index', 'store', 'update']);
    });

    Route::prefix('inventory')->name('inventory.')->group(function () {
        Route::get('/', [InventoryController::class, 'index'])->name('index');
        Route::resource('properties', PropertyController::class)->only(['index', 'create', 'store']);
    });

    Route::prefix('hr')->name('hr.')->group(function () {
        Route::resource('employees', EmployeeController::class)->only(['index', 'create', 'store']);
    });
});

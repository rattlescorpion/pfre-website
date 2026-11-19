<?php

use App\\Http\\Controllers\\Auth\\AuthenticatedSessionController;
use App\\Http\\Controllers\\DashboardController;
use App\\Http\\Controllers\\LeadController;
use App\\Http\\Controllers\\PropertyController;
use App\\Http\\Controllers\\ProjectController;
use App\\Http\\Controllers\\Finance\\FinanceController;
use App\\Http\\Controllers\\DocumentController;
use App\\Http\\Controllers\\Hrms\\EmployeeController;
use App\\Http\\Controllers\\Crm\\TaskController;
use App\\Http\\Controllers\\Crm\\ERegistrationController;
use App\\Http\\Controllers\\Inventory\\InventoryController;
use Illuminate\\Support\\Facades\\Route;

// Public landing page.
Route::view('/', 'welcome')->name('home');

// Password-based staff sign-in. Account creation is intentionally controlled
// through the protected AdminSeeder; public self-registration is not enabled.
Route::middleware('guest')->group(function () {
    Route::get('/login', [AuthenticatedSessionController::class, 'create'])->name('login');
    Route::post('/login', [AuthenticatedSessionController::class, 'store'])
        ->middleware('throttle:auth')
        ->name('login.store');
});

Route::post('/logout', [AuthenticatedSessionController::class, 'destroy'])
    ->middleware('auth')
    ->name('logout');

// Authenticated application routes. Email verification is not enabled until
// verification routes and the complete verification workflow are implemented.
Route::middleware('auth')->group(function () {
    Route::get('/dashboard', [DashboardController::class, 'index'])->name('dashboard');

    Route::prefix('crm')->name('crm.')->group(function () {
        Route::resource('leads', LeadController::class);
        Route::resource('tasks', TaskController::class);
        Route::resource('e-registrations', ERegistrationController::class);
        Route::post('leads/{lead}/assign', [LeadController::class, 'assign'])->name('leads.assign');
        Route::get('contacts/export', [LeadController::class, 'export'])->name('contacts.export');
    });

    Route::prefix('inventory')->name('inventory.')->group(function () {
        Route::get('/', [InventoryController::class, 'index'])->name('index');
        Route::resource('projects', ProjectController::class);
        Route::resource('properties', PropertyController::class);
        Route::get('map-view', [PropertyController::class, 'map'])->name('map');
        Route::post('{id}/status', [InventoryController::class, 'updateStatus'])->name('status.update');
    });

    Route::prefix('finance')->name('finance.')->group(function () {
        Route::get('invoices', [FinanceController::class, 'index'])->name('invoices.index');
        Route::get('invoices/create', [FinanceController::class, 'create'])->name('invoices.create');
        Route::post('calculate-gst', [FinanceController::class, 'gst'])->name('calculate.gst');
        Route::post('calculate-stamp-duty', [FinanceController::class, 'stampDuty'])->name('calculate.stampduty');
        Route::get('reports', [FinanceController::class, 'reports'])->name('reports');
    });

    Route::prefix('hr')->name('hr.')->group(function () {
        Route::resource('employees', EmployeeController::class);
    });

    Route::prefix('documents')->name('documents.')->group(function () {
        Route::get('templates', [DocumentController::class, 'index'])->name('templates.index');
        Route::post('generate/{type}', [DocumentController::class, 'generate'])->name('generate');
        Route::get('archive', [DocumentController::class, 'archive'])->name('archive');
    });
});

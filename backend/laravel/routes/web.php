<?php

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Route;
use Illuminate\Http\Request;
use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\Auth\PasswordEnrollmentController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\LeadController;
use App\Http\Controllers\ContactWorkspaceController;
use App\Http\Controllers\PropertyController;
use App\Http\Controllers\ProjectController;
use App\Http\Controllers\Hrms\EmployeeController;
use App\Http\Middleware\ResolveWebsiteTenant;
use App\Http\Middleware\TenantDatabaseContext;

Route::get('/healthz', static fn () => response()->json(['status' => 'ok']))->name('healthz');

Route::get('/healthz/database', static function () {
    try {
        DB::select('select 1');
        return response()->json(['status' => 'ok', 'database' => 'connected']);
    } catch (\Throwable) {
        return response()->json(['status' => 'error', 'database' => 'unavailable'], 503);
    }
})->name('healthz.database');

Route::get('/healthz/cache', static function () {
    $key = 'healthz:cache-probe:'.Str::uuid();

    try {
        Cache::put($key, 'ok', 5);
        $connected = Cache::get($key) === 'ok';
        Cache::forget($key);

        return response()->json([
            'status' => $connected ? 'ok' : 'error',
            'cache' => $connected ? 'connected' : 'unavailable',
        ], $connected ? 200 : 503);
    } catch (\Throwable) {
        return response()->json(['status' => 'error', 'cache' => 'unavailable'], 503);
    }
})->name('healthz.cache');

Route::get('/healthz/ready', static function () {
    $key = 'healthz:ready-probe:'.Str::uuid();

    try {
        DB::select('select 1');
        Cache::put($key, 'ok', 5);
        $cacheConnected = Cache::get($key) === 'ok';
        Cache::forget($key);

        if (!$cacheConnected) {
            return response()->json(['status' => 'unavailable'], 503);
        }

        return response()->json(['status' => 'ok']);
    } catch (\Throwable) {
        return response()->json(['status' => 'unavailable'], 503);
    }
})->name('healthz.ready');

Route::view('/', 'welcome')->name('home');

Route::middleware('guest')->group(function () {
    Route::get('/login', [LoginController::class, 'create'])->name('login');
    Route::post('/login', [LoginController::class, 'store'])->middleware('throttle:5,1')->name('login.store');
});

Route::get('/account/security/password-enrollment', [PasswordEnrollmentController::class, 'create'])
    ->middleware('throttle:10,1')
    ->name('password-enrollment.create');
Route::post('/account/security/password-enrollment', [PasswordEnrollmentController::class, 'sendLink'])
    ->middleware('throttle:password-enrollment-send')
    ->name('password-enrollment.send');

Route::get('/account/security/password-enrollment/expired', [PasswordEnrollmentController::class, 'expired'])
    ->name('password-enrollment.expired');
Route::get('/account/security/password-enrollment/{token}', [PasswordEnrollmentController::class, 'show'])
    ->where('token', '[A-Za-z0-9]{64}')
    ->middleware('throttle:10,1')
    ->name('password-enrollment.form');
Route::post('/account/security/password-enrollment/{token}', [PasswordEnrollmentController::class, 'store'])
    ->where('token', '[A-Za-z0-9]{64}')
    ->middleware('throttle:5,1')
    ->name('password-enrollment.store');

Route::post('/logout', [LoginController::class, 'destroy'])
    ->middleware(ResolveWebsiteTenant::class)
    ->name('logout');

Route::middleware([ResolveWebsiteTenant::class, TenantDatabaseContext::class])->group(function () {
    Route::get('/account/diagnostics/database', static function (Request $request) {
        $tenant = $request->attributes->get('website_tenant', []);
        $roles = is_array($tenant['role_keys'] ?? null) ? $tenant['role_keys'] : [];

        if (!in_array('owner', $roles, true) && !in_array('super_admin', $roles, true)) {
            abort(403);
        }

        try {
            $identity = DB::selectOne(
                "select current_setting('neon.branch_id', true) as branch_id, current_schema() as current_schema"
            );
            $configuredSchema = (string) config('database.connections.pgsql.search_path', '');
            $schemaExists = $configuredSchema !== '' && DB::table('information_schema.schemata')
                ->where('schema_name', $configuredSchema)
                ->exists();

            $requiredTables = ['organizations', 'contacts', 'pfre_crm_leads', 'projects', 'properties'];
            $tables = [];
            foreach ($requiredTables as $table) {
                $tables[$table] = $identity?->current_schema !== null && DB::table('information_schema.tables')
                    ->where('table_schema', $identity->current_schema)
                    ->where('table_name', $table)
                    ->exists();
            }

            return response()->json([
                'status' => 'ok',
                'branch_id' => $identity?->branch_id,
                'current_schema' => $identity?->current_schema,
                'configured_schema' => $configuredSchema,
                'configured_schema_exists' => $schemaExists,
                'required_tables_in_current_schema' => $tables,
                'all_required_tables_present' => !in_array(false, $tables, true),
            ]);
        } catch (\Throwable) {
            return response()->json([
                'status' => 'error',
                'database' => 'unavailable_or_misconfigured',
            ], 503);
        }
    })->middleware('throttle:10,1')->name('account.diagnostics.database');

    Route::get('/dashboard', [DashboardController::class, 'index'])
        ->middleware('website.permission:dashboard.view')
        ->name('dashboard');

    Route::prefix('crm')->name('crm.')->middleware('website.permission:crm.view')->group(function () {
        Route::get('/leads', [LeadController::class, 'index'])->name('leads.index');
        Route::get('/leads/{leadId}', [LeadController::class, 'show'])->whereUuid('leadId')->name('leads.show');
        Route::get('/leads/{leadId}/edit', [LeadController::class, 'edit'])->whereUuid('leadId')
            ->middleware('website.permission:crm.update')->name('leads.edit');
        Route::patch('/leads/{leadId}', [LeadController::class, 'update'])->whereUuid('leadId')
            ->middleware('website.permission:crm.update')->name('leads.update');
        Route::delete('/leads/{leadId}', [LeadController::class, 'archive'])->whereUuid('leadId')
            ->middleware('website.permission:crm.delete')->name('leads.archive');
        Route::get('/leads/create', [LeadController::class, 'create'])
            ->middleware('website.permission:crm.create')->name('leads.create');
        Route::post('/leads', [LeadController::class, 'store'])
            ->middleware('website.permission:crm.create')->name('leads.store');
        Route::view('/leave-and-license', 'crm.leave-and-license.index')
            ->middleware('website.permission:crm.view')->name('leave-and-license.index');
        Route::view('/leave-and-license/sop', 'crm.leave-and-license.sop')->name('leave-and-license.sop');
    });

    Route::prefix('contacts')->name('contacts.')->middleware('website.permission:contacts.view')->group(function () {
        Route::get('/', [ContactWorkspaceController::class, 'index'])->name('index');
        Route::get('/create', [ContactWorkspaceController::class, 'create'])->middleware('website.permission:contacts.manage')->name('create');
        Route::post('/', [ContactWorkspaceController::class, 'store'])->middleware('website.permission:contacts.manage')->name('store');
        Route::get('/{contactId}', [ContactWorkspaceController::class, 'show'])->name('show');
        Route::get('/{contactId}/edit', [ContactWorkspaceController::class, 'edit'])->middleware('website.permission:contacts.manage')->name('edit');
        Route::patch('/{contactId}', [ContactWorkspaceController::class, 'update'])->middleware('website.permission:contacts.manage')->name('update');
        Route::delete('/{contactId}', [ContactWorkspaceController::class, 'archive'])->middleware('website.permission:contacts.manage')->name('archive');
    });

    Route::prefix('inventory')->name('inventory.')->middleware('website.permission:sales.view')->group(function () {
        Route::get('/projects', [ProjectController::class, 'index'])->name('projects.index');
        Route::get('/projects/create', [ProjectController::class, 'create'])->middleware('website.permission:sales.manage')->name('projects.create');
        Route::post('/projects', [ProjectController::class, 'store'])->middleware('website.permission:sales.manage')->name('projects.store');
        Route::get('/projects/{projectId}', [ProjectController::class, 'show'])->name('projects.show');
        Route::get('/projects/{projectId}/edit', [ProjectController::class, 'edit'])->middleware('website.permission:sales.manage')->name('projects.edit');
        Route::patch('/projects/{projectId}', [ProjectController::class, 'update'])->middleware('website.permission:sales.manage')->name('projects.update');
        Route::delete('/projects/{projectId}', [ProjectController::class, 'archive'])->middleware('website.permission:sales.manage')->name('projects.archive');
        Route::post('/projects/{projectId}/companies', [ProjectController::class, 'storeCompanyLink'])->middleware('website.permission:sales.manage')->name('projects.companies.store');
        Route::delete('/projects/{projectId}/companies/{linkId}', [ProjectController::class, 'archiveCompanyLink'])->whereNumber('linkId')->middleware('website.permission:sales.manage')->name('projects.companies.archive');
        Route::post('/projects/{projectId}/buildings', [ProjectController::class, 'storeBuilding'])->middleware('website.permission:sales.manage')->name('projects.buildings.store');
        Route::post('/projects/{projectId}/buildings/{buildingId}/floors', [ProjectController::class, 'storeFloor'])->whereNumber('buildingId')->middleware('website.permission:sales.manage')->name('projects.floors.store');
        Route::post('/projects/{projectId}/unit-configurations', [ProjectController::class, 'storeUnitConfiguration'])->middleware('website.permission:sales.manage')->name('projects.unit-configurations.store');
        Route::patch('/projects/{projectId}/buildings/{buildingId}', [ProjectController::class, 'updateBuilding'])->whereNumber('buildingId')->middleware('website.permission:sales.manage')->name('projects.buildings.update');
        Route::patch('/projects/{projectId}/buildings/{buildingId}/floors/{floorId}', [ProjectController::class, 'updateFloor'])->whereNumber('buildingId')->whereNumber('floorId')->middleware('website.permission:sales.manage')->name('projects.floors.update');
        Route::patch('/projects/{projectId}/unit-configurations/{configurationId}', [ProjectController::class, 'updateUnitConfiguration'])->whereNumber('configurationId')->middleware('website.permission:sales.manage')->name('projects.unit-configurations.update');
        Route::get('/properties', [PropertyController::class, 'index'])->name('properties.index');
        Route::get('/properties/create', [PropertyController::class, 'create'])->middleware('website.permission:sales.manage')->name('properties.create');
        Route::post('/properties', [PropertyController::class, 'store'])->middleware('website.permission:sales.manage')->name('properties.store');
        Route::get('/properties/{propertyId}', [PropertyController::class, 'show'])->name('properties.show');
        Route::get('/properties/{propertyId}/edit', [PropertyController::class, 'edit'])->middleware('website.permission:sales.manage')->name('properties.edit');
        Route::patch('/properties/{propertyId}', [PropertyController::class, 'update'])->middleware('website.permission:sales.manage')->name('properties.update');
        Route::delete('/properties/{propertyId}', [PropertyController::class, 'archive'])->middleware('website.permission:sales.manage')->name('properties.archive');
    });

    Route::prefix('hr')->name('hr.')->middleware('website.permission:employees.view')->group(function () {
        Route::get('/employees', [EmployeeController::class, 'index'])->name('employees.index');
    });
});

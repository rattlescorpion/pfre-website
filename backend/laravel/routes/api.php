<?php

declare(strict_types=1);

use App\Http\Controllers\Api\Crm\ERegistrationApiController;
use App\Http\Controllers\Api\Website\PropertyOwnershipController;
use App\Http\Controllers\Api\Website\PropertyStructureController;
use App\Http\Controllers\Api\Website\Property360Controller;
use App\Http\Controllers\Api\Website\ProjectStructureController;
use App\Http\Controllers\Api\Website\ProjectStructureLifecycleController;
use App\Http\Controllers\Api\Website\ProjectPhaseController;
use App\Http\Controllers\Api\Website\TenantReadController;
use App\Http\Controllers\Api\Website\CrmLeadController;
use App\Http\Controllers\Api\Website\ContactController;
use App\Http\Controllers\Api\Website\CrmNotificationController;
use App\Http\Controllers\Api\Website\LeaveLicenseController;
use App\Http\Controllers\Api\Website\OrganizationCsvExportController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| PFRE-Omni API Routes - Version 1
|--------------------------------------------------------------------------
|
| e-Registration endpoints retain their existing Sanctum authentication.
| The separate website-session group exposes tenant-scoped reads and
| ownership relationship operations through the shared PFRE session.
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

Route::prefix('website/v1')
    ->middleware(['website.tenant', 'website.tenant.database-context', 'throttle:api'])
    ->group(function () {
        Route::middleware('website.permission:real_estate_projects.manage')->group(function () {
            Route::post('/projects/{projectId}/buildings', [ProjectStructureController::class, 'storeBuilding'])->name('api.website.projects.buildings.store');
            Route::patch('/buildings/{buildingId}', [ProjectStructureController::class, 'updateBuilding'])->whereNumber('buildingId')->name('api.website.buildings.update');
            Route::post('/buildings/{buildingId}/floors', [ProjectStructureController::class, 'storeFloor'])->whereNumber('buildingId')->name('api.website.buildings.floors.store');
            Route::patch('/floors/{floorId}', [ProjectStructureController::class, 'updateFloor'])->whereNumber('floorId')->name('api.website.floors.update');
            Route::post('/projects/{projectId}/unit-configurations', [ProjectStructureController::class, 'storeUnitConfiguration'])->name('api.website.projects.unit-configurations.store');
            Route::patch('/unit-configurations/{configurationId}', [ProjectStructureController::class, 'updateUnitConfiguration'])->whereNumber('configurationId')->name('api.website.unit-configurations.update');
            Route::post('/buildings/{buildingId}/archive', [ProjectStructureLifecycleController::class, 'archiveBuilding'])->whereNumber('buildingId')->name('api.website.buildings.archive');
            Route::post('/buildings/{buildingId}/restore', [ProjectStructureLifecycleController::class, 'restoreBuilding'])->whereNumber('buildingId')->name('api.website.buildings.restore');
            Route::post('/floors/{floorId}/archive', [ProjectStructureLifecycleController::class, 'archiveFloor'])->whereNumber('floorId')->name('api.website.floors.archive');
            Route::post('/floors/{floorId}/restore', [ProjectStructureLifecycleController::class, 'restoreFloor'])->whereNumber('floorId')->name('api.website.floors.restore');
            Route::post('/unit-configurations/{configurationId}/archive', [ProjectStructureLifecycleController::class, 'archiveUnitConfiguration'])->whereNumber('configurationId')->name('api.website.unit-configurations.archive');
            Route::post('/unit-configurations/{configurationId}/restore', [ProjectStructureLifecycleController::class, 'restoreUnitConfiguration'])->whereNumber('configurationId')->name('api.website.unit-configurations.restore');
        });

        Route::middleware('website.permission:real_estate_projects.manage')->group(function () {
            Route::post('/projects/{projectId}/phases', [ProjectPhaseController::class, 'store'])->name('api.website.projects.phases.store');
            Route::post('/project-phases/{phaseId}/approvals', [ProjectPhaseController::class, 'storeApproval'])->name('api.website.project-phases.approvals.store');
            Route::post('/project-phases/{phaseId}/professionals', [ProjectPhaseController::class, 'storeProfessional'])->name('api.website.project-phases.professionals.store');
        });

        Route::middleware('website.permission:real_estate_projects.view')->group(function () {
            Route::get('/projects/{projectId}/phases', [ProjectPhaseController::class, 'index'])->name('api.website.projects.phases.index');
            Route::get('/projects', [TenantReadController::class, 'projects']);
            Route::get('/projects/{projectId}', [TenantReadController::class, 'project']);
            Route::get('/projects/{projectId}/inventory-summary', [ProjectStructureController::class, 'inventorySummary'])->name('api.website.projects.inventory-summary');
            Route::get('/projects/{projectId}/buildings', [TenantReadController::class, 'buildings']);
            Route::get('/buildings/{buildingId}/floors', [TenantReadController::class, 'floors'])->whereNumber('buildingId');
            Route::get('/projects/{projectId}/unit-configurations', [TenantReadController::class, 'unitConfigurations']);
        });

        Route::middleware('website.permission:sales.manage')->group(function () {
            Route::post('/properties/{propertyId}/measurements', [Property360Controller::class, 'storeMeasurement'])->name('api.website.properties.measurements.store');
            Route::post('/properties/{propertyId}/timeline', [Property360Controller::class, 'storeTimelineEvent'])->name('api.website.properties.timeline.store');
            Route::patch('/properties/{propertyId}/structure', [PropertyStructureController::class, 'update'])->name('api.website.properties.structure.update');
        });

        Route::middleware('website.permission:sales.view')->group(function () {
            Route::get('/properties/360', [Property360Controller::class, 'index'])->name('api.website.properties.360.index');
            Route::get('/properties/{propertyId}/360', [Property360Controller::class, 'show'])->name('api.website.properties.360.show');
            Route::get('/properties', [TenantReadController::class, 'properties']);
            Route::get('/properties/{propertyId}', [TenantReadController::class, 'property']);
        });

        Route::middleware('website.permission:companies.view')->group(function () {
            Route::get('/companies', [TenantReadController::class, 'companies'])->name('api.website.companies.index');
            Route::get('/companies/{companyId}', [TenantReadController::class, 'company'])->whereUuid('companyId')->name('api.website.companies.show');
        });

        Route::middleware('website.permission:contacts.view')->group(function () {
            Route::get('/contacts', [TenantReadController::class, 'contacts']);
            Route::get('/contacts/{contactId}', [TenantReadController::class, 'contact']);
            Route::get('/contacts/{contactId}/timeline', [TenantReadController::class, 'contactTimeline']);
        });

        Route::middleware('website.permission:contacts.manage')->group(function () {
            Route::post('/contacts', [ContactController::class, 'store'])->name('api.website.contacts.store');
            Route::patch('/contacts/{contactId}', [ContactController::class, 'update'])->name('api.website.contacts.update');
            Route::delete('/contacts/{contactId}', [ContactController::class, 'destroy'])->name('api.website.contacts.archive');
        });

        Route::middleware('website.permission:crm.view')->group(function () {
            Route::get('/crm/leave-and-license/properties', [LeaveLicenseController::class, 'properties'])->name('api.website.leave-license.properties');
            Route::get('/crm/leave-and-license/reminders', [LeaveLicenseController::class, 'reminders'])->name('api.website.leave-license.reminders');
            Route::get('/crm/leave-and-license/pending-registration', [LeaveLicenseController::class, 'pendingRegistration'])->name('api.website.leave-license.pending-registration');
            Route::get('/crm/leave-and-license', [LeaveLicenseController::class, 'index'])->name('api.website.leave-license.index');
            Route::get('/crm/leave-and-license/{agreementId}', [LeaveLicenseController::class, 'show'])->whereUuid('agreementId')->name('api.website.leave-license.show');
            Route::get('/crm/leave-and-license/{agreementId}/documents/{documentId}', [LeaveLicenseController::class, 'downloadDocument'])->whereUuid('agreementId')->whereUuid('documentId')->name('api.website.leave-license.documents.download');

            Route::middleware('website.permission:crm.create')->group(function () {
                Route::post('/crm/leave-and-license', [LeaveLicenseController::class, 'store'])->name('api.website.leave-license.store');
                Route::post('/crm/leave-and-license/{agreementId}/parties', [LeaveLicenseController::class, 'addParty'])->whereUuid('agreementId')->name('api.website.leave-license.parties.store');
                Route::post('/crm/leave-and-license/{agreementId}/payments', [LeaveLicenseController::class, 'storePayment'])->whereUuid('agreementId')->name('api.website.leave-license.payments.store');
                Route::post('/crm/leave-and-license/{agreementId}/documents', [LeaveLicenseController::class, 'uploadDocument'])->whereUuid('agreementId')->name('api.website.leave-license.documents.store');
            });

            Route::middleware('website.permission:crm.update')->group(function () {
                Route::patch('/crm/leave-and-license/{agreementId}', [LeaveLicenseController::class, 'update'])->whereUuid('agreementId')->name('api.website.leave-license.update');
                Route::patch('/crm/leave-and-license/{agreementId}/payments/{paymentId}', [LeaveLicenseController::class, 'updatePayment'])->whereUuid('agreementId')->whereUuid('paymentId')->name('api.website.leave-license.payments.update');
                Route::delete('/crm/leave-and-license/{agreementId}/documents/{documentId}', [LeaveLicenseController::class, 'deleteDocument'])->whereUuid('agreementId')->whereUuid('documentId')->name('api.website.leave-license.documents.delete');
            });
            Route::get('/crm/notifications', [CrmNotificationController::class, 'index'])
                ->name('api.website.crm.notifications.index');
            Route::patch('/crm/notifications/{notificationId}/read', [CrmNotificationController::class, 'markRead'])
                ->whereUuid('notificationId')
                ->name('api.website.crm.notifications.read');

            Route::middleware('website.permission:crm.create')->group(function () {
                Route::post('/crm/leads', [CrmLeadController::class, 'store'])->name('api.website.crm.leads.store');
            });

            Route::middleware('website.permission:crm.update')->group(function () {
                Route::patch('/crm/leads/{leadId}', [CrmLeadController::class, 'update'])->name('api.website.crm.leads.update');
            });

            Route::middleware('website.permission:crm.delete')->group(function () {
                Route::delete('/crm/leads/{leadId}', [CrmLeadController::class, 'destroy'])->name('api.website.crm.leads.destroy');
            });


            Route::get('/crm/leads', [TenantReadController::class, 'leads']);
            Route::get('/crm/leads/{leadId}', [TenantReadController::class, 'lead']);
            Route::get('/crm/leads/{leadId}/activity', [TenantReadController::class, 'leadActivity']);
        });

        Route::middleware('website.permission:employees.manage')->group(function () {
            Route::post('/crm/team-member-accounts', [CrmNotificationController::class, 'linkTeamMember'])
                ->name('api.website.crm.team-member-accounts.link');
        });

        Route::middleware([
            'website.permission:sales.view',
            'website.permission:contacts.view',
        ])->group(function () {
            Route::get('/ownership/export.pdf', [PropertyOwnershipController::class, 'export'])
                ->name('api.website.ownership.export');
            Route::get('/properties/{propertyId}/contacts', [PropertyOwnershipController::class, 'forProperty'])
                ->name('api.website.ownership.property.index');
            Route::get('/contacts/{contactId}/properties', [PropertyOwnershipController::class, 'forContact'])
                ->name('api.website.ownership.contact.index');
        });

        Route::middleware([
            'website.permission:sales.manage',
            'website.permission:contacts.manage',
        ])->group(function () {
            Route::post('/properties/{propertyId}/contacts', [PropertyOwnershipController::class, 'storeForProperty'])
                ->name('api.website.ownership.store');
            Route::patch('/property-contact-links/{linkId}', [PropertyOwnershipController::class, 'update'])
                ->whereNumber('linkId')
                ->name('api.website.ownership.update');
            Route::delete('/property-contact-links/{linkId}', [PropertyOwnershipController::class, 'destroy'])
                ->whereNumber('linkId')
                ->name('api.website.ownership.destroy');
        });
        Route::get('/export.zip', [OrganizationCsvExportController::class, 'download'])
            ->middleware('throttle:3,1')
            ->name('api.website.organization.export');
    });

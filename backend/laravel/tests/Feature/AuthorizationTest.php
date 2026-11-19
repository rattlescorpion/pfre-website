<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Http\Requests\Crm\StoreERegistrationRequest;
use App\Http\Requests\Crm\UpdateERegistrationRequest;
use Laravel\Sanctum\Sanctum;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class AuthorizationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::create('users', function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->string('password');
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('roles', function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('guard_name')->default('web');
            $table->string('display_name')->nullable();
            $table->boolean('is_system_role')->default(false);
            $table->text('description')->nullable();
            $table->timestamps();
        });

        Schema::create('permissions', function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('guard_name')->default('web');
            $table->string('display_name')->nullable();
            $table->string('module')->nullable();
            $table->timestamps();
        });

        Schema::create('user_roles', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id');
            $table->foreignId('role_id');
            $table->timestamps();
        });

        Schema::create('user_permissions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id');
            $table->foreignId('permission_id');
            $table->boolean('is_granted')->default(true);
            $table->timestamps();
        });


        Schema::create('audit_logs', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('user_id')->nullable();
            $table->string('event');
            $table->string('auditable_type');
            $table->unsignedBigInteger('auditable_id')->nullable();
            $table->json('old_values')->nullable();
            $table->json('new_values')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->timestamps();
        });

        Schema::create('role_permissions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('role_id');
            $table->foreignId('permission_id');
            $table->timestamps();
        });
    }

    public function test_user_role_and_permission_inheritance_uses_pfre_pivot_tables(): void
    {
        $user = User::create(['name' => 'Agent', 'email' => 'agent@example.test', 'password' => 'secret']);
        $role = Role::create(['name' => 'field_agent', 'guard_name' => 'web']);
        $permission = Permission::create(['name' => 'e-registrations.view', 'guard_name' => 'web']);

        $user->roles()->attach($role->id);
        $role->permissions()->attach($permission->id);

        $this->assertTrue($user->hasRole('field_agent'));
        $this->assertTrue($user->hasAnyRole(['field_agent', 'accountant']));
        $this->assertTrue($user->hasPermission('e-registrations.view'));
    }

    public function test_explicit_user_permission_denial_overrides_role_grant(): void
    {
        $user = User::create(['name' => 'Agent', 'email' => 'agent@example.test', 'password' => 'secret']);
        $role = Role::create(['name' => 'field_agent', 'guard_name' => 'web']);
        $permission = Permission::create(['name' => 'e-registrations.view', 'guard_name' => 'web']);

        $user->roles()->attach($role->id);
        $role->permissions()->attach($permission->id);
        $user->permissions()->attach($permission->id, ['is_granted' => false]);

        $this->assertFalse($user->hasPermission('e-registrations.view'));
    }

    public function test_authenticated_user_without_permission_is_forbidden_from_e_registration_api(): void
    {
        $user = User::create([
            'name' => 'Restricted Agent',
            'email' => 'restricted@example.test',
            'password' => 'secret',
        ]);

        Sanctum::actingAs($user);

        $this->getJson('/api/v1/crm/registrations')->assertForbidden();
    }


    public function test_store_request_denies_user_without_create_permission(): void
    {
        $user = User::create([
            'name' => 'Restricted Agent',
            'email' => 'no-create@example.test',
            'password' => 'secret',
        ]);

        $request = new StoreERegistrationRequest();
        $request->setUserResolver(fn () => $user);

        $this->assertFalse($request->authorize());
    }

    public function test_update_request_denies_user_without_update_permission(): void
    {
        $user = User::create([
            'name' => 'Restricted Agent',
            'email' => 'no-update@example.test',
            'password' => 'secret',
        ]);

        $request = new UpdateERegistrationRequest();
        $request->setUserResolver(fn () => $user);

        $this->assertFalse($request->authorize());
    }

    public function test_user_without_verification_permission_cannot_view_registration_status(): void
    {
        $user = User::create([
            'name' => 'Restricted Agent',
            'email' => 'no-verify@example.test',
            'password' => 'secret',
        ]);

        Sanctum::actingAs($user);

        $this->getJson('/api/v1/crm/registrations/123/verification')->assertForbidden();
    }

    public function test_update_request_requires_approval_permission_for_status_changes(): void
    {
        $user = User::create([
            'name' => 'Sales Editor',
            'email' => 'sales-editor@example.test',
            'password' => 'secret',
        ]);
        $updatePermission = Permission::create(['name' => 'e-registrations.update', 'guard_name' => 'web']);
        $user->permissions()->attach($updatePermission->id, ['is_granted' => true]);

        $request = new UpdateERegistrationRequest();
        $request->setUserResolver(fn () => $user);
        $request->merge(['filing_status' => 'Approved']);

        $this->assertFalse($request->authorize());
    }

    public function test_update_request_allows_non_status_changes_with_update_permission(): void
    {
        $user = User::create([
            'name' => 'Sales Editor',
            'email' => 'sales-editor-basic@example.test',
            'password' => 'secret',
        ]);
        $updatePermission = Permission::create(['name' => 'e-registrations.update', 'guard_name' => 'web']);
        $user->permissions()->attach($updatePermission->id, ['is_granted' => true]);

        $request = new UpdateERegistrationRequest();
        $request->setUserResolver(fn () => $user);
        $request->merge(['party_one_name' => 'Updated Seller']);

        $this->assertTrue($request->authorize());
    }

}

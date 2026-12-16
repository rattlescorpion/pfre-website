<?php

namespace Database\Seeders;

use App\Models\Role;
use App\Models\Permission;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed non-sensitive baseline configuration only.
     *
     * User accounts must be provisioned through the secured administration
     * workflow or by running AdminSeeder with explicit environment values.
     * Never create a shared or hardcoded administrator credential here.
     */
    public function run(): void
    {
        app()[\Spatie\Permission\PermissionRegistrar::class]->forgetCachedPermissions();

        $this->command?->info('Seeding baseline system settings...');

        $settings = [
            ['key' => 'company_name', 'value' => 'Property Finder Real Estate', 'group' => 'general'],
            ['key' => 'established_date', 'value' => '2018-08-01', 'group' => 'general'],
            ['key' => 'base_location', 'value' => 'Mumbai, Maharashtra', 'group' => 'general'],
            ['key' => 'gst_percentage', 'value' => '18', 'group' => 'finance'],
            ['key' => 'default_metro_cess', 'value' => '1', 'group' => 'finance'],
        ];

        foreach ($settings as $setting) {
            DB::table('settings')->updateOrInsert(
                ['key' => $setting['key']],
                [
                    'value' => $setting['value'],
                    'group' => $setting['group'],
                    'updated_at' => now(),
                    'created_at' => now(),
                ]
            );
        }

        $this->command?->info('Seeding baseline system roles...');

        $roles = [
            ['name' => 'proprietor', 'display_name' => 'Proprietor', 'is_system_role' => true],
            ['name' => 'sales_manager', 'display_name' => 'Sales Manager', 'is_system_role' => true],
            ['name' => 'field_agent', 'display_name' => 'Field Agent', 'is_system_role' => false],
            ['name' => 'accountant', 'display_name' => 'Accountant', 'is_system_role' => true],
        ];

        foreach ($roles as $roleData) {
            Role::firstOrCreate(
                [
                    'name' => $roleData['name'],
                    'guard_name' => 'web',
                ],
                [
                    'display_name' => $roleData['display_name'],
                    'is_system_role' => $roleData['is_system_role'],
                ]
            );
        }


        $permissionDefinitions = [
            'e-registrations.view' => 'View e-Registrations',
            'e-registrations.create' => 'Create e-Registrations',
            'e-registrations.update' => 'Update e-Registrations',
            'e-registrations.verify' => 'View e-Registration verification status',
            'e-registrations.approve' => 'Approve or reject e-Registrations',
        ];

        $permissionIds = [];
        foreach ($permissionDefinitions as $name => $displayName) {
            $permission = Permission::firstOrCreate(
                ['name' => $name, 'guard_name' => 'web'],
                ['display_name' => $displayName, 'module' => 'e-registrations']
            );
            $permissionIds[$name] = $permission->id;
        }

        $rolePermissionMap = [
            'proprietor' => array_keys($permissionDefinitions),
            'sales_manager' => array_keys($permissionDefinitions),
            'field_agent' => ['e-registrations.view', 'e-registrations.create'],
            'accountant' => ['e-registrations.view'],
        ];

        foreach ($rolePermissionMap as $roleName => $permissionNames) {
            $role = Role::where('name', $roleName)->where('guard_name', 'web')->first();
            if ($role) {
                $role->permissions()->syncWithoutDetaching(
                    array_map(fn (string $name): int => $permissionIds[$name], $permissionNames)
                );
            }
        }

        $this->command?->info('PFRE e-Registration permissions assigned to baseline roles.');

        $this->command?->info('PFRE baseline settings, roles and permissions seeded. No user accounts or passwords were created.');
    }
}

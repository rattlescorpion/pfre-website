<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Spatie\Permission\Models\Role;

class UserSeeder extends Seeder
{
    /**
     * Create baseline PFRE roles only.
     *
     * Real staff accounts must be created through the secured user
     * administration workflow or an explicitly configured provisioning
     * process. Never seed production users with shared default passwords.
     */
    public function run(): void
    {
        foreach (['Proprietor', 'Sales Manager', 'Real Estate Agent'] as $roleName) {
            Role::firstOrCreate([
                'name' => $roleName,
                'guard_name' => 'web',
            ]);
        }

        $this->command?->info('PFRE baseline roles ensured.');
    }
}

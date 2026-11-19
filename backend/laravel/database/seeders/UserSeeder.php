<?php

namespace Database\Seeders;

use App\Models\Role;
use Illuminate\Database\Seeder;

class UserSeeder extends Seeder
{
    public function run(): void
    {
        $roles = [
            'proprietor' => 'Proprietor',
            'sales_manager' => 'Sales Manager',
            'field_agent' => 'Field Agent',
            'accountant' => 'Accountant',
        ];

        foreach ($roles as $name => $displayName) {
            Role::firstOrCreate(
                ['name' => $name, 'guard_name' => 'web'],
                ['display_name' => $displayName, 'is_system_role' => $name !== 'field_agent']
            );
        }

        $this->command?->info('PFRE baseline roles ensured; no user accounts were created.');
    }
}

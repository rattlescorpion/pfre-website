<?php

namespace Database\Seeders;

use App\Models\Role;
use App\Models\Permission;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

class AdminSeeder extends Seeder
{
    public function run(): void
    {
        $email = (string) env('PFRE_INITIAL_ADMIN_EMAIL', '');
        $password = (string) env('PFRE_INITIAL_ADMIN_PASSWORD', '');

        if ($email === '' || $password === '') {
            throw new RuntimeException('Set PFRE_INITIAL_ADMIN_EMAIL and PFRE_INITIAL_ADMIN_PASSWORD before running AdminSeeder.');
        }

        if (strlen($password) < 14) {
            throw new RuntimeException('PFRE_INITIAL_ADMIN_PASSWORD must be at least 14 characters long.');
        }

        $this->call(DatabaseSeeder::class);

        $adminRole = Role::firstOrCreate(
            ['name' => 'super-admin', 'guard_name' => 'web'],
            ['display_name' => 'Super Admin', 'is_system_role' => true]
        );

        $admin = User::firstOrCreate(
            ['email' => $email],
            [
                'name' => (string) env('PFRE_INITIAL_ADMIN_NAME', 'PFRE System Admin'),
                'phone' => (string) env('PFRE_INITIAL_ADMIN_PHONE', ''),
                'password' => Hash::make($password),
                'status' => 'active',
                'email_verified_at' => now(),
            ]
        );

        $admin->roles()->syncWithoutDetaching([$adminRole->id]);
        $adminRole->permissions()->syncWithoutDetaching(
            Permission::query()->where('guard_name', 'web')->pluck('id')->all()
        );

        $this->command?->info('Initial administrator ensured: ' . $email);
    }
}

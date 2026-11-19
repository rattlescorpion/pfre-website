<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use RuntimeException;
use Spatie\Permission\Models\Role;

class AdminSeeder extends Seeder
{
    /**
     * Create the initial administrator only when explicitly configured.
     *
     * Set PFRE_INITIAL_ADMIN_EMAIL, PFRE_INITIAL_ADMIN_NAME,
     * PFRE_INITIAL_ADMIN_PHONE and PFRE_INITIAL_ADMIN_PASSWORD in the
     * deployment environment before running this seeder.
     */
    public function run(): void
    {
        $email = (string) env('PFRE_INITIAL_ADMIN_EMAIL', '');
        $password = (string) env('PFRE_INITIAL_ADMIN_PASSWORD', '');

        if ($email === '' || $password === '') {
            throw new RuntimeException(
                'Set PFRE_INITIAL_ADMIN_EMAIL and PFRE_INITIAL_ADMIN_PASSWORD before running AdminSeeder.'
            );
        }

        if (strlen($password) < 14) {
            throw new RuntimeException('PFRE_INITIAL_ADMIN_PASSWORD must be at least 14 characters long.');
        }

        $adminRole = Role::firstOrCreate([
            'name' => 'Super Admin',
            'guard_name' => 'web',
        ]);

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

        $admin->assignRole($adminRole);

        $this->command?->info('Initial administrator ensured: ' . $email);
    }
}

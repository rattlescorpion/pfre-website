<?php

declare(strict_types=1);

namespace App\Auth;

use Illuminate\Auth\GenericUser;

final class WebsiteTenantPrincipal extends GenericUser
{
    /** @var array<int, string> */
    private array $permissionKeys;

    /** @var array<int, string> */
    private array $roleKeys;

    public function __construct(array $attributes, array $roleKeys, array $permissionKeys)
    {
        parent::__construct($attributes);
        $this->roleKeys = array_values(array_unique($roleKeys));
        $this->permissionKeys = array_values(array_unique($permissionKeys));
    }

    public function hasPermission(string $permission): bool
    {
        return in_array($permission, $this->permissionKeys, true);
    }

    public function hasRole(string $role): bool
    {
        return in_array($role, $this->roleKeys, true);
    }

    /** @return array<int, string> */
    public function roleKeys(): array
    {
        return $this->roleKeys;
    }

    /** @return array<int, string> */
    public function permissionKeys(): array
    {
        return $this->permissionKeys;
    }
}

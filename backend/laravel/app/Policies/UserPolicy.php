<?php declare(strict_types=1);

namespace App\Policies;

use App\Models\User;
use Illuminate\Auth\Access\HandlesAuthorization;

class UserPolicy
{
    use HandlesAuthorization;

    public function before(User $user, $ability): ?bool
    {
        return $user->hasRole('super-admin') ? true : null;
    }

    public function viewAny(User $user): bool
    {
        return $user->hasAnyRole(['proprietor', 'sales_manager']);
    }

    public function view(User $user, User $model): bool
    {
        return $user->id === $model->id
            || ($user->hasAnyRole(['proprietor', 'sales_manager']));
    }

    public function create(User $user): bool
    {
        return $user->hasRole('proprietor');
    }

    public function update(User $user, User $model): bool
    {
        return $user->id === $model->id || $user->hasRole('proprietor');
    }

    public function delete(User $user, User $model): bool
    {
        return $user->hasRole('proprietor') && $user->id !== $model->id;
    }

    public function restore(User $user, User $model): bool
    {
        return $user->hasRole('proprietor');
    }

    public function forceDelete(User $user, User $model): bool
    {
        return $user->hasRole('super-admin');
    }
}

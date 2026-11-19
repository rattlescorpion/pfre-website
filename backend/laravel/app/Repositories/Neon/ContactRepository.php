<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

final class ContactRepository extends TenantScopedReadRepository
{
    protected string $table = 'contacts';

    // Deceased contacts remain visible for legal/ownership history; life_status
    // is a lifecycle attribute, not a deletion marker.
}

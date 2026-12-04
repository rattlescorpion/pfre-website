<?php declare(strict_types=1);

namespace App\Repositories\Crm;

use App\Repositories\BaseRepository;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class ERegistrationRepository extends BaseRepository
{
    protected string $table = 'e_registrations';

    public function paginate(int $perPage = 25): LengthAwarePaginator
    {
        return DB::table($this->table)->orderByDesc('created_at')->paginate($perPage);
    }

    protected array $fillable = [
        'property_id',
        'document_number',
        'party_one_name',
        'party_two_name',
        'execution_date',
        'expiry_date',
        'agreement_value',
        'stamp_duty_paid',
        'registration_fee',
        'gst_amount',
        'scan_copy_path',
        'filing_status',
        'pan_number',
        'aadhaar_number',
    ];
}

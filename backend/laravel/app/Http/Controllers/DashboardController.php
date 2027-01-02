<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Tenancy\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Carbon\Carbon;

final class DashboardController extends Controller
{
    public function index(Request $request, TenantContext $tenant)
    {
        $greeting = match (true) {
            Carbon::now()->hour < 12 => 'Morning',
            Carbon::now()->hour < 17 => 'Afternoon',
            default => 'Evening',
        };

        $organizationId = $tenant->organizationId();

        $kpis = [
            'active_leads' => DB::table('pfre_crm_leads')
                ->where('organization_id', $organizationId)
                ->whereNull('deleted_at')
                ->whereNotIn('stage', ['closed', 'lost'])
                ->count(),
            'active_properties' => DB::table('properties')
                ->where('organization_id', $organizationId)
                ->where('is_deleted', false)
                ->count(),
            'active_projects' => DB::table('projects')
                ->where('organization_id', $organizationId)
                ->count(),
            'contacts' => DB::table('contacts')
                ->where('organization_id', $organizationId)
                ->count(),
        ];

        $recentLeads = DB::table('pfre_crm_leads')
            ->select(['id', 'name', 'phone', 'intent', 'stage', 'created_at'])
            ->where('organization_id', $organizationId)
            ->whereNull('deleted_at')
            ->orderByDesc('created_at')
            ->limit(5)
            ->get();

        return view('dashboard', compact('greeting', 'kpis', 'recentLeads'));
    }
}

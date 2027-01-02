<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Tenancy\TenantContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\View\View;

final class LeadController extends Controller
{
    public function create(): View
    {
        return view('leads.create');
    }

    public function store(Request $request, TenantContext $tenant): RedirectResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'phone' => ['required', 'string', 'max:40'],
            'email' => ['nullable', 'email', 'max:254'],
            'intent' => ['required', 'in:buy,rent,commercial,lease,legal,other'],
            'budget_min' => ['nullable', 'numeric', 'min:0'],
            'budget_max' => ['nullable', 'numeric', 'min:0', 'gte:budget_min'],
            'preferred_location' => ['nullable', 'string', 'max:160'],
            'source' => ['nullable', 'string', 'max:80'],
            'stage' => ['required', 'in:new,contacted,visit_scheduled,negotiation,closed,lost'],
            'notes' => ['nullable', 'string', 'max:10000'],
        ]);

        $budget = null;
        if (($data['budget_min'] ?? null) !== null || ($data['budget_max'] ?? null) !== null) {
            $minimum = ($data['budget_min'] ?? null) !== null ? number_format((float) $data['budget_min'], 0, '.', '') : '0';
            $maximum = ($data['budget_max'] ?? null) !== null ? number_format((float) $data['budget_max'], 0, '.', '') : 'Open';
            $budget = $minimum . ' - ' . $maximum;
        }

        $actorId = (string) auth()->id();
        $now = now();

        DB::table('pfre_crm_leads')->insert([
            'id' => (string) Str::uuid(),
            'organization_id' => $tenant->organizationId(),
            'name' => trim($data['name']),
            'phone' => trim($data['phone']),
            'email' => $data['email'] ?? null,
            'intent' => $data['intent'],
            'locality' => $data['preferred_location'] ?? null,
            'budget' => $budget,
            'stage' => $data['stage'],
            'source' => ($data['source'] ?? null) ?: 'manual',
            'notes' => $data['notes'] ?? null,
            'created_by' => $actorId,
            'updated_by' => $actorId,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return redirect()->route('dashboard')->with('success', 'Lead added successfully.');
    }
}

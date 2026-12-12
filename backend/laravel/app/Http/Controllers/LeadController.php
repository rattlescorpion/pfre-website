<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Services\Crm\CrmLeadWriteService;
use App\Tenancy\TenantContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

final class LeadController extends Controller
{
    public function create(): View
    {
        return view('leads.create');
    }

    public function store(
        Request $request,
        TenantContext $tenant,
        CrmLeadWriteService $leads
    ): RedirectResponse {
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
            $minimum = ($data['budget_min'] ?? null) !== null
                ? number_format((float) $data['budget_min'], 0, '.', '')
                : '0';
            $maximum = ($data['budget_max'] ?? null) !== null
                ? number_format((float) $data['budget_max'], 0, '.', '')
                : 'Open';
            $budget = $minimum.' - '.$maximum;
        }

        $context = $request->attributes->get('website_tenant', []);
        $actorId = auth()->id() !== null ? (string) auth()->id() : null;
        $actorEmail = is_array($context) && !empty($context['email'])
            ? (string) $context['email']
            : null;

        $leads->create($tenant, [
            'name' => $data['name'],
            'phone' => $data['phone'],
            'email' => $data['email'] ?? null,
            'intent' => $data['intent'],
            'locality' => $data['preferred_location'] ?? null,
            'budget' => $budget,
            'stage' => $data['stage'],
            'source' => ($data['source'] ?? null) ?: 'manual',
            'notes' => $data['notes'] ?? null,
        ], $actorId, $actorEmail);

        return redirect()->route('dashboard')->with('success', 'Lead added successfully.');
    }
}

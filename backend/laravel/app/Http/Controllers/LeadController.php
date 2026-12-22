<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Repositories\Neon\CrmLeadRepository;
use App\Services\Crm\CrmLeadWriteService;
use App\Tenancy\TenantContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

final class LeadController extends Controller
{
    public function index(Request $request, CrmLeadRepository $leads): View
    {
        $search = trim((string) $request->query('search', ''));
        $stage = (string) $request->query('stage', '');
        $rows = $leads->list(200);

        if ($search !== '') {
            $needle = mb_strtolower($search);
            $rows = $rows->filter(static fn ($lead): bool =>
                str_contains(mb_strtolower((string) $lead->name), $needle)
                || str_contains(mb_strtolower((string) $lead->phone), $needle)
                || str_contains(mb_strtolower((string) ($lead->email ?? '')), $needle)
                || str_contains(mb_strtolower((string) ($lead->locality ?? '')), $needle)
            );
        }

        if ($stage !== '' && in_array($stage, ['new', 'contacted', 'visit_scheduled', 'negotiation', 'closed', 'lost'], true)) {
            $rows = $rows->where('stage', $stage);
        }

        return view('leads.index', [
            'leads' => $rows->values(),
            'search' => $search,
            'stage' => $stage,
            'totalCount' => $leads->list(200)->count(),
        ]);
    }

    public function create(): View
    {
        return view('leads.create');
    }

    public function show(string $leadId, CrmLeadRepository $leads): View
    {
        $lead = $leads->find($leadId);
        abort_if($lead === null, 404);
        return view('leads.show', [
            'lead' => $lead,
            'activity' => $leads->activity($leadId, 100),
        ]);
    }

    public function edit(string $leadId, CrmLeadRepository $leads): View
    {
        $lead = $leads->find($leadId);
        abort_if($lead === null, 404);
        return view('leads.edit', compact('lead'));
    }

    public function store(
        Request $request,
        TenantContext $tenant,
        CrmLeadWriteService $leads
    ): RedirectResponse {
        $data = $this->validatedLead($request, true);
        $leads->create($tenant, $this->writeData($data), $this->actorId(), $this->actorEmail($request));
        return redirect()->route('crm.leads.index')->with('success', 'Lead added successfully.');
    }

    public function update(
        Request $request,
        string $leadId,
        TenantContext $tenant,
        CrmLeadWriteService $leads
    ): RedirectResponse {
        $data = $this->validatedLead($request, false);
        $updated = $leads->update($tenant, $leadId, $this->writeData($data), $this->actorId(), $this->actorEmail($request));
        abort_if($updated === null, 404);
        return redirect()->route('crm.leads.show', $leadId)->with('success', 'Lead updated successfully.');
    }

    public function archive(
        Request $request,
        string $leadId,
        TenantContext $tenant,
        CrmLeadWriteService $leads
    ): RedirectResponse {
        $archived = $leads->archive($tenant, $leadId, $this->actorId(), $this->actorEmail($request));
        abort_unless($archived, 404);
        return redirect()->route('crm.leads.index')->with('success', 'Lead archived. It remains in the audit trail.');
    }

    private function validatedLead(Request $request, bool $creating): array
    {
        return $request->validate([
            'name' => [$creating ? 'required' : 'sometimes', 'string', 'max:180'],
            'phone' => [$creating ? 'required' : 'sometimes', 'string', 'max:40'],
            'email' => ['nullable', 'email', 'max:254'],
            'intent' => ['sometimes', 'in:buy,rent,commercial,lease,legal,other'],
            'budget_min' => ['nullable', 'numeric', 'min:0'],
            'budget_max' => ['nullable', 'numeric', 'min:0', 'gte:budget_min'],
            'preferred_location' => ['nullable', 'string', 'max:160'],
            'source' => ['nullable', 'string', 'max:80'],
            'stage' => ['sometimes', 'in:new,contacted,visit_scheduled,negotiation,closed,lost'],
            'follow_up_at' => ['nullable', 'date'],
            'follow_up_at_time' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:10000'],
        ]);
    }

    private function writeData(array $data): array
    {
        $write = [];
        foreach (['name', 'phone', 'email', 'intent', 'stage', 'source', 'notes'] as $key) {
            if (array_key_exists($key, $data)) $write[$key] = $data[$key];
        }
        if (array_key_exists('preferred_location', $data)) $write['locality'] = $data['preferred_location'];
        if (array_key_exists('budget_min', $data) || array_key_exists('budget_max', $data)) {
            $min = ($data['budget_min'] ?? null) !== null ? number_format((float) $data['budget_min'], 0, '.', '') : '0';
            $max = ($data['budget_max'] ?? null) !== null ? number_format((float) $data['budget_max'], 0, '.', '') : 'Open';
            $write['budget'] = $min.' - '.$max;
        }
        if (array_key_exists('follow_up_at', $data)) $write['follow_up_at'] = $data['follow_up_at'];
        if (array_key_exists('follow_up_at_time', $data)) $write['follow_up_at_time'] = $data['follow_up_at_time'];
        return $write;
    }

    private function actorId(): ?string
    {
        return auth()->id() !== null ? (string) auth()->id() : null;
    }

    private function actorEmail(Request $request): ?string
    {
        $context = $request->attributes->get('website_tenant', []);
        return is_array($context) && !empty($context['email']) ? (string) $context['email'] : null;
    }
}

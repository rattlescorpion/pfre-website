<?php

declare(strict_types=1);

namespace App\\Http\\Controllers;

use App\\Repositories\\Neon\\ContactRepository;
use App\\Services\\Contacts\\ContactWriteService;
use App\\Tenancy\\TenantContext;
use Illuminate\\Http\\RedirectResponse;
use Illuminate\\Http\\Request;
use Illuminate\\Support\\Facades\\DB;
use Illuminate\\View\\View;

final class ContactWorkspaceController extends Controller
{
    public function index(Request $request, ContactRepository $contacts): View
    {
        $search = trim((string) $request->query('search', ''));
        $type = trim((string) $request->query('type', ''));
        $lifeStatus = trim((string) $request->query('life_status', ''));
        $rows = $contacts->list(200);

        if ($search !== '') {
            $needle = mb_strtolower($search);
            $rows = $rows->filter(static function ($contact) use ($needle): bool {
                foreach (['display_name', 'first_name', 'middle_name', 'last_name', 'primary_phone', 'wa_phone', 'email', 'company', 'city'] as $field) {
                    if (str_contains(mb_strtolower((string) ($contact->{$field} ?? '')), $needle)) return true;
                }
                return false;
            });
        }
        if ($type !== '') $rows = $rows->where('contact_type', $type);
        if ($lifeStatus !== '') $rows = $rows->where('life_status', $lifeStatus);

        return view('contacts.index', [
            'contacts' => $rows->values(),
            'search' => $search,
            'type' => $type,
            'lifeStatus' => $lifeStatus,
            'totalCount' => $contacts->list(200)->count(),
        ]);
    }

    public function create(TenantContext $tenant): View
    {
        return view('contacts.form', ['contact' => null, 'nameSuggestions' => $this->nameSuggestions($tenant), 'teamMembers' => $this->teamMembers($tenant)]);
    }

    public function store(Request $request, TenantContext $tenant, ContactWriteService $writer): RedirectResponse
    {
        $data = $this->validated($request, true);
        $result = $writer->create($tenant, $data, $this->actorId($request), $request->boolean('confirm_duplicate'));

        if (!$result['created']) {
            return redirect()->back()->withInput()->with('duplicate_candidates', $result['duplicates']);
        }

        return redirect()->route('contacts.show', $result['contact']['id'])->with('success', 'Contact created. New name tokens were added to the shared dictionary.');
    }

    public function show(string $contactId, ContactRepository $contacts): View
    {
        $contact = $contacts->find($contactId);
        abort_if($contact === null, 404);
        return view('contacts.show', ['contact' => $contact, 'timeline' => $contacts->timeline($contactId, 100)]);
    }

    public function edit(string $contactId, ContactRepository $contacts, TenantContext $tenant): View
    {
        $contact = $contacts->find($contactId);
        abort_if($contact === null, 404);
        return view('contacts.form', ['contact' => $contact, 'nameSuggestions' => $this->nameSuggestions($tenant), 'teamMembers' => $this->teamMembers($tenant)]);
    }

    public function update(Request $request, string $contactId, TenantContext $tenant, ContactWriteService $writer): RedirectResponse
    {
        $data = $this->validated($request, false);
        $contact = $writer->update($tenant, $contactId, $data, $this->actorId($request));
        abort_if($contact === null, 404);
        return redirect()->route('contacts.show', $contactId)->with('success', 'Contact updated. Name dictionary and ordered name parts are synchronized.');
    }

    public function archive(Request $request, string $contactId, TenantContext $tenant, ContactWriteService $writer): RedirectResponse
    {
        $archived = $writer->archive($tenant, $contactId, 'Archived from Contacts 360°', $this->actorId($request));
        abort_unless($archived, 404);
        return redirect()->route('contacts.index')->with('success', 'Contact archived. The record and timeline are retained.');
    }

    private function validated(Request $request, bool $creating): array
    {
        return $request->validate([
            'prefix' => ['nullable', 'string', 'max:40'],
            'first_name' => [$creating ? 'required' : 'sometimes', 'string', 'max:180'],
            'middle_name' => ['nullable', 'string', 'max:180'],
            'last_name' => ['nullable', 'string', 'max:180'],
            'nickname' => ['nullable', 'string', 'max:120'],
            'company' => ['nullable', 'string', 'max:255'],
            'primary_phone' => ['nullable', 'string', 'max:40'],
            'wa_phone' => ['nullable', 'string', 'max:40'],
            'email' => ['nullable', 'email', 'max:254'],
            'birthday' => ['nullable', 'date'],
            'anniversary' => ['nullable', 'date'],
            'contact_type' => ['nullable', 'string', 'max:80'],
            'budget_range' => ['nullable', 'string', 'max:120'],
            'address' => ['nullable', 'string', 'max:2000'],
            'city' => ['nullable', 'string', 'max:120'],
            'notes' => ['nullable', 'string', 'max:10000'],
            'vip_starred' => ['sometimes', 'boolean'],
            'life_status' => ['sometimes', 'in:alive,deceased,unknown'],
            'death_date' => ['nullable', 'date'],
            'assigned_team_member_id' => ['nullable', 'integer', 'min:1'],
            'confirm_duplicate' => ['sometimes', 'boolean'],
        ]);
    }

    private function nameSuggestions(TenantContext $tenant): array
    {
        return DB::table('names')->where('organization_id', $tenant->organizationId())
            ->orderBy('name')->limit(200)->pluck('name')->all();
    }

    private function teamMembers(TenantContext $tenant): array
    {
        return DB::table('pfre_team_members')->where('organization_id', $tenant->organizationId())
            ->where('status', 'active')->orderBy('full_name')->get(['id', 'full_name', 'job_title'])->all();
    }

    private function actorId(Request $request): ?string
    {
        $context = $request->attributes->get('website_tenant', []);
        return is_array($context) && !empty($context['user_id']) ? (string) $context['user_id'] : null;
    }
}

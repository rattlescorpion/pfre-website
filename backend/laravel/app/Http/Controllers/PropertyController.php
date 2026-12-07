<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Tenancy\TenantContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\View\View;

final class PropertyController extends Controller
{
    public function index(TenantContext $tenant): View
    {
        $properties = DB::table('properties as p')
            ->leftJoin('projects as pr', function ($join) {
                $join->on('pr.id', '=', 'p.project_id')->on('pr.organization_id', '=', 'p.organization_id');
            })
            ->select([
                'p.id',
                'p.title as name',
                'p.property_type as type',
                'p.price_display as price',
                'p.locality',
                'pr.name as project_name',
                'pr.district',
                'pr.taluka',
                'pr.village',
                'p.intent',
            ])
            ->where('p.organization_id', $tenant->organizationId())
            ->where('p.is_deleted', false)
            ->orderByDesc('p.created_at')
            ->limit(200)
            ->get();

        return view('properties.index', compact('properties'));
    }

    public function create(TenantContext $tenant): View
    {
        $projects = DB::table('projects')
            ->where('organization_id', $tenant->organizationId())
            ->orderBy('name')
            ->get(['id', 'name', 'district', 'taluka', 'village', 'locality', 'city', 'state', 'postal_code', 'full_address']);

        return view('properties.create', compact('projects'));
    }

    public function store(Request $request, TenantContext $tenant): RedirectResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'type' => ['required', 'in:flat_apartment,shop,office,plot,villa'],
            'intent' => ['required', 'in:buy,rent,commercial,lease'],
            'price' => ['nullable', 'numeric', 'min:0'],
            'project_id' => ['required', 'string', 'max:255'],
            'address' => ['nullable', 'string', 'max:2000'],
        ]);

        $project = DB::table('projects')
            ->where('organization_id', $tenant->organizationId())
            ->where('id', $data['project_id'])
            ->first(['id', 'name', 'district', 'taluka', 'village', 'locality', 'full_address']);
        if ($project === null) {
            return back()->withErrors(['project_id' => 'Select a project belonging to your organisation.'])->withInput();
        }

        $priceDisplay = isset($data['price']) && $data['price'] !== ''
            ? '₹' . number_format((float) $data['price'], 0, '.', ',')
            : 'Price on request';

        $unitAddress = trim((string) ($data['address'] ?? ''));
        $fullAddress = $unitAddress !== '' ? $unitAddress : null;

        DB::table('properties')->insert([
            'id' => (string) Str::uuid(),
            'organization_id' => $tenant->organizationId(),
            'title' => trim($data['name']),
            'intent' => $data['intent'],
            'property_type' => $data['type'],
            'property_category' => 'private',
            'project_id' => $project->id,
            'locality' => $project->locality ?? '',
            'address' => $fullAddress,
            'price_display' => $priceDisplay,
            'price_numeric' => isset($data['price']) ? (int) $data['price'] : 0,
            'authority_name' => '',
            'authority_details' => '',
            'furnishing' => '',
            'rental_arrangement' => 'standard_rent',
            'is_deleted' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return redirect()->route('inventory.properties.index')
            ->with('success', 'Property added to your workspace.');
    }
}

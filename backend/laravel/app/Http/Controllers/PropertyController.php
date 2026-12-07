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
        $properties = DB::table('properties')
            ->select([
                'id',
                'title as name',
                'property_type as type',
                'price_display as price',
                'locality',
                'district',
                'taluka',
                'village',
                'intent',
            ])
            ->where('organization_id', $tenant->organizationId())
            ->where('is_deleted', false)
            ->orderByDesc('created_at')
            ->limit(200)
            ->get();

        return view('properties.index', compact('properties'));
    }

    public function create(): View
    {
        return view('properties.create');
    }

    public function store(Request $request, TenantContext $tenant): RedirectResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'type' => ['required', 'in:flat_apartment,shop,office,plot,villa'],
            'intent' => ['required', 'in:buy,rent,commercial,lease'],
            'price' => ['nullable', 'numeric', 'min:0'],
            'address' => ['required', 'string', 'max:2000'],
            'locality' => ['required', 'string', 'max:160'],
            'district' => ['required', 'in:Ahilyanagar,Akola,Amravati,Beed,Bhandara,Buldhana,Chandrapur,Chhatrapati Sambhajinagar,Dharashiv,Dhule,Gadchiroli,Gondia,Hingoli,Jalgaon,Jalna,Kolhapur,Latur,Mumbai City,Mumbai Suburban,Nagpur,Nanded,Nandurbar,Nashik,Palghar,Parbhani,Pune,Raigad,Ratnagiri,Sangli,Satara,Sindhudurg,Solapur,Thane,Wardha,Washim,Yavatmal'],
            'taluka' => ['nullable', 'string', 'max:160'],
            'village' => ['nullable', 'string', 'max:160'],
            'city' => ['nullable', 'string', 'max:100'],
            'state' => ['nullable', 'string', 'max:100'],
            'pincode' => ['nullable', 'string', 'max:10'],
        ]);

        $priceDisplay = isset($data['price']) && $data['price'] !== ''
            ? '₹' . number_format((float) $data['price'], 0, '.', ',')
            : 'Price on request';

        $addressParts = [trim($data['address'])];
        foreach (['city', 'state', 'pincode'] as $field) {
            if (!empty($data[$field])) $addressParts[] = trim($data[$field]);
        }
        $fullAddress = implode(', ', $addressParts);

        DB::table('properties')->insert([
            'id' => (string) Str::uuid(),
            'organization_id' => $tenant->organizationId(),
            'title' => trim($data['name']),
            'intent' => $data['intent'],
            'property_type' => $data['type'],
            'property_category' => 'private',
            'locality' => trim($data['locality']),
            'district' => $data['district'],
            'taluka' => $data['taluka'] ?? null,
            'village' => $data['village'] ?? null,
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

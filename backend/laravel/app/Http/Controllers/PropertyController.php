<?php

namespace App\Http\Controllers;

use App\Services\Crm\PropertyService;
use App\Http\Requests\Crm\StorePropertyRequest;

class PropertyController extends Controller
{
    public function __construct(protected PropertyService $service)
    {
    }

    public function index()
    {
        return view('properties.index', ['properties' => $this->service->getAll()]);
    }

    public function create()
    {
        return view('properties.create');
    }

    public function store(StorePropertyRequest $request)
    {
        $this->service->create($request->validated(), (int) auth()->id());

        return redirect()->route('inventory.properties.index')
            ->with('success', 'Property added to inventory.');
    }
}

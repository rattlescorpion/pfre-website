<?php declare(strict_types=1);

namespace App\Http\Controllers;

use App\Services\Crm\LeadService;
use Illuminate\Http\Request;

final class LeadController extends Controller
{
    public function __construct(
        private readonly LeadService $leadService
    ) {}

    public function create()
    {
        return view('leads.create');
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:150',
            'phone' => 'required|string|max:15',
        ]);

        $this->leadService->create($validated, (int) auth()->id());

        return redirect()->route('dashboard');
    }
}

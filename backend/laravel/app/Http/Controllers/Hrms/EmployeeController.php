<?php

namespace App\Http\Controllers\Hrms;

use App\Http\Controllers\Controller;
use App\Services\Hrms\EmployeeService;

class EmployeeController extends Controller
{
    public function __construct(protected EmployeeService $service) {}

    public function index()
    {
        return view('hrms.employees.index', [
            'employees' => $this->service->getAll()
        ]);
    }
}

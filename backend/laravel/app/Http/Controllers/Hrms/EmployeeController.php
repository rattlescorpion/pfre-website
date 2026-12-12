<?php

declare(strict_types=1);

namespace App\Http\Controllers\Hrms;

use App\Http\Controllers\Controller;
use App\Services\Hrms\EmployeeService;
use Illuminate\View\View;

final class EmployeeController extends Controller
{
    public function index(EmployeeService $service): View
    {
        return view('hrms.employees.index', [
            'employees' => $service->getAll(),
        ]);
    }
}

@extends('layouts.app')
@section('title', 'Team Directory')
@section('page-title', 'HRMS / Employees')
@section('content')
<div class="pfre-page">
    <x-page-header eyebrow="Human Resources" title="Team Directory" description="View employee records available in your workspace." />
    <section class="pfre-card">
        <div class="pfre-card-header">
            <h2 class="text-base font-semibold text-gray-900 dark:text-white">Employees</h2>
            <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ $employees->count() }} records in this view</p>
        </div>
        <div class="overflow-x-auto">
            <table class="pfre-table">
                <thead class="pfre-table-heading"><tr>
                    <th scope="col" class="pfre-table-cell">Employee ID</th><th scope="col" class="pfre-table-cell">Name</th><th scope="col" class="pfre-table-cell">Department</th><th scope="col" class="pfre-table-cell">Status</th><th scope="col" class="pfre-table-cell">Added</th>
                </tr></thead>
                <tbody class="pfre-table-row">
                @forelse($employees as $employee)
                    <tr class="transition hover:bg-gray-50 dark:hover:bg-gray-700/40">
                        <td class="whitespace-nowrap px-5 py-4 font-mono text-sm font-medium text-primary-600">{{ $employee->employee_code }}</td>
                        <td class="whitespace-nowrap px-5 py-4 text-sm font-semibold text-gray-900 dark:text-white">{{ $employee->full_name }}</td>
                        <td class="whitespace-nowrap px-5 py-4 text-sm text-gray-600 dark:text-gray-300">{{ $employee->department ?: '—' }}</td>
                        <td class="whitespace-nowrap px-5 py-4"><span class="inline-flex rounded-full px-2.5 py-1 text-xs font-semibold {{ $employee->status === 'active' ? 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' }}">{{ ucfirst($employee->status) }}</span></td>
                        <td class="whitespace-nowrap px-5 py-4 text-sm text-gray-500 dark:text-gray-400">{{ $employee->created_at ? \Illuminate\Support\Carbon::parse($employee->created_at)->format('d M Y') : '—' }}</td>
                    </tr>
                @empty
                    <tr><td colspan="5" class="pfre-empty-state"><p class="font-semibold text-gray-900 dark:text-white">No employees found</p><p class="mt-1">Team member records will appear here when provisioned.</p></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </section>
</div>
@endsection

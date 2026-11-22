@extends('layouts.app')

@section('title', 'Team Directory')
@section('page-title', 'HRMS / Employees')

@section('content')
<div class="mx-auto max-w-7xl space-y-6">
    <div>
        <p class="text-sm font-medium text-primary-600">Human Resources</p>
        <h1 class="mt-1 text-2xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-3xl">Team Directory</h1>
        <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">View employee records available in your workspace.</p>
    </div>
    <section class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div class="border-b border-gray-200 px-5 py-4 dark:border-gray-700"><h2 class="text-base font-semibold text-gray-900 dark:text-white">Employees</h2><p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ $employees->count() }} records in this view</p></div>
        <div class="overflow-x-auto">
            <table class="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead class="bg-gray-50 dark:bg-gray-700/60"><tr>
                    <th class="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-300">Employee ID</th>
                    <th class="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-300">Name</th>
                    <th class="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-300">Department</th>
                    <th class="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-300">Status</th>
                    <th class="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-300">Joined</th>
                </tr></thead>
                <tbody class="divide-y divide-gray-200 bg-white dark:divide-gray-700 dark:bg-gray-800">
                @forelse($employees as $employee)
                    <tr class="transition hover:bg-gray-50 dark:hover:bg-gray-700/40">
                        <td class="whitespace-nowrap px-5 py-4 font-mono text-sm font-medium text-primary-600">{{ $employee->employee_no }}</td>
                        <td class="whitespace-nowrap px-5 py-4 text-sm font-semibold text-gray-900 dark:text-white">{{ $employee->name }}</td>
                        <td class="whitespace-nowrap px-5 py-4 text-sm text-gray-600 dark:text-gray-300">{{ $employee->department }}</td>
                        <td class="whitespace-nowrap px-5 py-4"><span class="inline-flex rounded-full px-2.5 py-1 text-xs font-semibold {{ $employee->status === 'active' ? 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' }}">{{ ucfirst($employee->status) }}</span></td>
                        <td class="whitespace-nowrap px-5 py-4 text-sm text-gray-500 dark:text-gray-400">{{ $employee->created_at ? $employee->created_at->format('d M Y') : '—' }}</td>
                    </tr>
                @empty
                    <tr><td colspan="5" class="px-5 py-14 text-center"><p class="text-sm font-semibold text-gray-900 dark:text-white">No employees found</p><p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Employee records will appear here when provisioned.</p></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </section>
</div>
@endsection
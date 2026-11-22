{{-- resources/views/components/data-table.blade.php --}}
@props(['headers' => [], 'rows' => [], 'emptyMessage' => 'No records found.'])

<div
    x-data="{ search: '' }"
    x-effect="if ($refs.tableBody) { $refs.tableBody.querySelectorAll('[data-table-record]').forEach((row) => { row.hidden = search.trim() !== '' && !row.textContent.toLowerCase().includes(search.trim().toLowerCase()); }); }"
    class="bg-white dark:bg-gray-800 shadow rounded-lg"
>
    <div class="p-4 border-b border-gray-200 dark:border-gray-700">
        <div class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
            <div class="relative w-full sm:max-w-sm">
                <label class="sr-only" for="data-table-search">Search table records</label>
                <input
                    id="data-table-search"
                    type="search"
                    x-model="search"
                    placeholder="Search records..."
                    aria-label="Search table records"
                    class="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-white rounded-md focus:ring-primary-500 focus:border-primary-500"
                >
                <svg class="absolute left-3 top-2.5 h-5 w-5 text-gray-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
                </svg>
            </div>
            <div class="sm:ml-4">
                {{ $slot }}
            </div>
        </div>
    </div>

    <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead class="bg-gray-50 dark:bg-gray-700">
                <tr>
                    @foreach($headers as $header)
                        <th scope="col" class="px-4 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                            {{ $header }}
                        </th>
                    @endforeach
                </tr>
            </thead>
            <tbody x-ref="tableBody" class="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
                @forelse($rows as $row)
                    <tr data-table-record class="hover:bg-gray-50 dark:hover:bg-gray-700">
                        {{ $row }}
                    </tr>
                @empty
                    <tr>
                        <td colspan="{{ max(1, count($headers)) }}" class="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                            <svg class="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"/>
                            </svg>
                            <p class="mt-2">{{ $emptyMessage }}</p>
                        </td>
                    </tr>
                @endforelse
            </tbody>
        </table>
    </div>
</div>

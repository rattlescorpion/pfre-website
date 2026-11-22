{{-- Reusable responsive table with an accessible, instance-specific client-side filter. --}}
@props(['headers' => [], 'rows' => [], 'emptyMessage' => 'No records found.'])

@php
    $searchId = 'data-table-search-' . \Illuminate\Support\Str::uuid();
@endphp

<section
    x-data="{
        search: '',
        hasResults: {{ count($rows) > 0 ? 'true' : 'false' }},
        filterRows() {
            if (!this.$refs.tableBody) return;
            const query = this.search.trim().toLocaleLowerCase();
            let visible = 0;
            this.$refs.tableBody.querySelectorAll('[data-table-record]').forEach((row) => {
                const matches = query === '' || row.textContent.toLocaleLowerCase().includes(query);
                row.hidden = !matches;
                if (matches) visible += 1;
            });
            this.hasResults = visible > 0;
        }
    }"
    x-effect="filterRows()"
    x-init="$nextTick(() => filterRows())"
    class="pfre-card"
>
    <div class="flex flex-col gap-3 border-b border-gray-200 p-4 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div class="relative w-full sm:max-w-sm">
            <label for="{{ $searchId }}" class="sr-only">Search table records</label>
            <input id="{{ $searchId }}" type="search" x-model="search" placeholder="Search records..." autocomplete="off"
                   class="pfre-form-control pl-10" aria-controls="{{ $searchId }}-table">
            <svg class="pointer-events-none absolute left-3 top-3 h-4 w-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m21 21-6-6m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z"/>
            </svg>
        </div>
        <div class="flex flex-wrap items-center gap-2">{{ $slot }}</div>
    </div>

    <div class="overflow-x-auto">
        <table id="{{ $searchId }}-table" class="pfre-table">
            <thead class="pfre-table-heading"><tr>
                @foreach ($headers as $header)
                    <th scope="col" class="pfre-table-cell">{{ $header }}</th>
                @endforeach
            </tr></thead>
            <tbody x-ref="tableBody" class="pfre-table-row">
                @forelse ($rows as $row)
                    <tr data-table-record class="transition-colors hover:bg-gray-50 dark:hover:bg-gray-700/40">{{ $row }}</tr>
                @empty
                    <tr><td colspan="{{ max(1, count($headers)) }}" class="pfre-empty-state">{{ $emptyMessage }}</td></tr>
                @endforelse
                @if (count($rows) > 0)
                    <tr x-cloak x-show="search.trim() !== '' && !hasResults">
                        <td colspan="{{ max(1, count($headers)) }}" class="pfre-empty-state" role="status">No matching records found. Try another search.</td>
                    </tr>
                @endif
            </tbody>
        </table>
    </div>
    <div class="flex items-center justify-between border-t border-gray-200 px-5 py-3 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400" aria-live="polite">
        <span>{{ count($rows) }} record(s) loaded</span>
        <span x-show="search.trim() !== ''">{{ count($rows) }} searchable record(s)</span>
    </div>
</section>
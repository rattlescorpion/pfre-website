{{-- Shared KPI card; trend colors are allowlisted to prevent arbitrary utility classes. --}}
@props(['title' => '', 'value' => '', 'icon' => '', 'trend' => null, 'trendColor' => 'green', 'description' => null])

@php
    $trendClasses = [
        'green' => 'text-green-700 dark:text-green-300',
        'red' => 'text-red-700 dark:text-red-300',
        'amber' => 'text-amber-700 dark:text-amber-300',
        'blue' => 'text-primary-700 dark:text-primary-300',
        'gray' => 'text-gray-600 dark:text-gray-300',
    ];
    $trendClass = $trendClasses[$trendColor] ?? $trendClasses['gray'];
@endphp

<article class="pfre-card p-5 transition-shadow duration-200 hover:shadow-md">
    <div class="flex min-w-0 items-start gap-4">
        @if ($icon)
            <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300" aria-hidden="true">
                <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="{{ $icon }}"/>
                </svg>
            </span>
        @endif
        <dl class="min-w-0 flex-1">
            <dt class="truncate text-sm font-medium text-gray-500 dark:text-gray-400">{{ $title }}</dt>
            <dd class="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span class="text-2xl font-bold tabular-nums tracking-tight text-gray-900 dark:text-white">{{ $value }}</span>
                @if ($trend)
                    <span class="text-xs font-semibold {{ $trendClass }}">{{ $trend }}</span>
                @endif
            </dd>
            @if ($description)
                <dd class="mt-1 text-xs text-gray-500 dark:text-gray-400">{{ $description }}</dd>
            @endif
        </dl>
    </div>
</article>
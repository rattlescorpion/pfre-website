@props(['href' => '#', 'icon' => '', 'active' => false])

@php
    $stateClasses = $active
        ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/25 dark:text-primary-300'
        : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-700 dark:hover:text-white';
@endphp

<a href="{{ $href }}"
   @if ($active) aria-current="page" @endif
   @click="sidebarOpen = false"
   {{ $attributes->class(['group flex min-h-10 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary-500', $stateClasses]) }}>
    @if ($icon)
        <svg class="h-5 w-5 shrink-0 opacity-80" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="{{ $icon }}"/>
        </svg>
    @endif
    <span class="min-w-0 truncate">{{ $slot }}</span>
    @if ($active)
        <span class="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-primary-600 dark:bg-primary-400" aria-hidden="true"></span>
    @endif
</a>
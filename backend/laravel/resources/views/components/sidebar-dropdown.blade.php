@props(['title' => '', 'icon' => '', 'openByDefault' => false])

<div class="space-y-1" x-data="{ open: @js($openByDefault) }">
    <button type="button" @click="open = !open"
            class="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-gray-600 transition-colors hover:bg-gray-50 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary-500 dark:text-gray-300 dark:hover:bg-gray-700 dark:hover:text-white"
            :aria-expanded="open.toString()">
        @if ($icon)
            <svg class="h-5 w-5 shrink-0 opacity-80" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="{{ $icon }}"/>
            </svg>
        @endif
        <span class="min-w-0 flex-1 truncate text-left">{{ $title }}</span>
        <svg class="h-4 w-4 shrink-0 transition-transform duration-150" :class="{ 'rotate-90': open }" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m9 5 7 7-7 7"/>
        </svg>
    </button>
    <div x-cloak x-show="open" x-transition.opacity class="space-y-1 pl-4" :aria-hidden="(!open).toString()">
        {{ $slot }}
    </div>
</div>
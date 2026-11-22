@props(['type' => 'buy'])

@php
    $classes = match ($type) {
        'buy' => 'bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300',
        'rent' => 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300',
        'sell' => 'bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
        'success', 'active', 'verified' => 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300',
        'warning', 'pending' => 'bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
        'danger', 'error', 'inactive' => 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300',
        default => 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
    };
@endphp

<span {{ $attributes->class(['inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold leading-4', $classes]) }}>
    {{ $slot }}
</span>
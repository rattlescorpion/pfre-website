{{-- Shared feedback component for success, error, warning and informational messages. --}}
@props(['type' => 'info', 'message' => '', 'dismissible' => false])

@php
    $styles = [
        'success' => 'border-green-300 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-900/20 dark:text-green-300',
        'error' => 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300',
        'warning' => 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300',
        'info' => 'border-primary-200 bg-primary-50 text-primary-800 dark:border-primary-800 dark:bg-primary-900/20 dark:text-primary-300',
    ];
    $style = $styles[$type] ?? $styles['info'];
@endphp

<div x-data="{ show: true }" x-show="show" x-cloak
     class="mb-5 flex items-start justify-between gap-4 rounded-xl border p-4 text-sm {{ $style }}"
     role="{{ $type === 'error' ? 'alert' : 'status' }}" aria-live="{{ $type === 'error' ? 'assertive' : 'polite' }}">
    <p class="min-w-0 flex-1 leading-6">{{ $message }}</p>
    @if ($dismissible)
        <button type="button" @click="show = false"
                class="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-black/5 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:hover:bg-white/10"
                aria-label="Dismiss notification">
            <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                <path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293 4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd"/>
            </svg>
        </button>
    @endif
</div>
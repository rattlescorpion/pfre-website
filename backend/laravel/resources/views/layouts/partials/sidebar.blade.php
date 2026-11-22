{{-- PFRE navigation: only links to routes with implemented views/actions. --}}
<aside
    class="fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-gray-200 bg-white shadow-xl transition-transform duration-200 ease-out dark:border-gray-700 dark:bg-gray-800 dark:shadow-none lg:translate-x-0 lg:shadow-none"
    :class="{ '-translate-x-full': !sidebarOpen, 'translate-x-0': sidebarOpen }"
    x-cloak
>
    <div class="flex min-h-16 shrink-0 items-center justify-between border-b border-gray-200 px-5 dark:border-gray-700">
        <a href="{{ route('dashboard') }}" class="flex min-w-0 flex-col leading-tight" aria-label="Property Finder Real Estate dashboard">
            <span class="truncate text-base font-extrabold tracking-tight text-primary-700 dark:text-primary-400">PROPERTY FINDER</span>
            <span class="text-xs font-semibold tracking-[0.2em] text-gray-500 dark:text-gray-400">REAL ESTATE</span>
        </a>
        <button type="button" @click="sidebarOpen = false" class="ml-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:text-gray-300 dark:hover:bg-gray-700 dark:hover:text-white lg:hidden" aria-label="Close navigation">
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m6 6 12 12M18 6 6 18"/></svg>
        </button>
    </div>

    <nav class="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        <x-sidebar-link href="{{ route('dashboard') }}" :active="request()->routeIs('dashboard')">Dashboard</x-sidebar-link>

        <p class="px-3 pb-2 pt-5 text-xs font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">CRM</p>
        <x-sidebar-link href="{{ route('crm.leads.create') }}" :active="request()->routeIs('crm.leads.*')">Add Lead</x-sidebar-link>

        <p class="px-3 pb-2 pt-5 text-xs font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">Inventory</p>
        <x-sidebar-link href="{{ route('inventory.properties.index') }}" :active="request()->routeIs('inventory.properties.index')">Properties</x-sidebar-link>
        <x-sidebar-link href="{{ route('inventory.properties.create') }}" :active="request()->routeIs('inventory.properties.create')">Add Property</x-sidebar-link>

        <p class="px-3 pb-2 pt-5 text-xs font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">HRMS</p>
        <x-sidebar-link href="{{ route('hr.employees.index') }}" :active="request()->routeIs('hr.employees.*')">Employees</x-sidebar-link>
    </nav>

    <div class="shrink-0 border-t border-gray-200 px-5 py-3 dark:border-gray-700">
        <p class="text-xs text-gray-500 dark:text-gray-400">PFRE Operations</p>
    </div>
</aside>
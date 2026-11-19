{{-- PFRE-Omni navigation: links only to registered, implemented routes. --}}
<aside
    class="fixed inset-y-0 left-0 z-50 w-64 bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700 transform transition-all duration-300 ease-in-out lg:translate-x-0"
    :class="{ '-translate-x-full': !sidebarOpen, 'translate-x-0': sidebarOpen }"
    x-cloak>

    <div class="flex items-center h-16 px-6 border-b border-gray-200 dark:border-gray-700">
        <a href="{{ route('dashboard') }}" class="flex items-center space-x-3">
            <svg class="w-8 h-8 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                      d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
            </svg>
            <span class="text-xl font-bold text-gray-900 dark:text-white">PFRE-Omni</span>
        </a>
    </div>

    <nav class="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main navigation">
        <x-sidebar-link href="{{ route('dashboard') }}" :active="request()->routeIs('dashboard')">
            Dashboard
        </x-sidebar-link>

        <div class="px-3 pt-5 pb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">CRM</div>
        <x-sidebar-link href="{{ route('crm.leads.create') }}" :active="request()->routeIs('crm.leads.*')">
            Add Lead
        </x-sidebar-link>
        <x-sidebar-link href="{{ route('crm.tasks.index') }}" :active="request()->routeIs('crm.tasks.*')">
            Tasks
        </x-sidebar-link>

        <div class="px-3 pt-5 pb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">Inventory</div>
        <x-sidebar-link href="{{ route('inventory.index') }}" :active="request()->routeIs('inventory.index')">
            Inventory Overview
        </x-sidebar-link>
        <x-sidebar-link href="{{ route('inventory.properties.index') }}" :active="request()->routeIs('inventory.properties.*')">
            Properties
        </x-sidebar-link>
        <x-sidebar-link href="{{ route('inventory.properties.create') }}" :active="request()->routeIs('inventory.properties.create')">
            Add Property
        </x-sidebar-link>

        <div class="px-3 pt-5 pb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">HRMS</div>
        <x-sidebar-link href="{{ route('hr.employees.index') }}" :active="request()->routeIs('hr.employees.*')">
            Employees
        </x-sidebar-link>
        <x-sidebar-link href="{{ route('hr.employees.create') }}" :active="request()->routeIs('hr.employees.create')">
            Add Employee
        </x-sidebar-link>
    </nav>
</aside>

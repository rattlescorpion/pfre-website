{{-- PFRE navigation: links are limited to implemented routes. --}}
<aside
    class="fixed inset-y-0 left-0 z-50 flex w-[17rem] flex-col border-r border-gray-200 bg-white shadow-xl transition-transform duration-200 ease-out dark:border-gray-700 dark:bg-gray-800 dark:shadow-none lg:translate-x-0 lg:shadow-none"
    :class="{ '-translate-x-full': !sidebarOpen, 'translate-x-0': sidebarOpen }"
    x-cloak
>
    <div class="flex min-h-[76px] shrink-0 items-center justify-between border-b border-gray-100 px-5 dark:border-gray-700">
        <a href="{{ route('dashboard') }}" class="flex min-w-0 flex-col leading-tight" aria-label="Omni 360° dashboard">
            <span class="truncate text-[15px] font-extrabold tracking-[-.04em] text-primary-700 dark:text-primary-400">OMNI 360°</span>
            <span class="mt-1 text-[10px] font-bold tracking-[.12em] text-gray-500 dark:text-gray-400">PROPERTY FINDER REAL ESTATE</span>
        </a>
        <button type="button" @click="sidebarOpen = false" class="ml-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:text-gray-300 dark:hover:bg-gray-700 dark:hover:text-white lg:hidden" aria-label="Close navigation">
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m6 6 12 12M18 6 6 18"/></svg>
        </button>
    </div>
    <nav class="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Main navigation">
        <p class="px-3 pb-2 text-[10px] font-extrabold uppercase tracking-[.16em] text-gray-400 dark:text-gray-500">Workspace</p>
        <x-sidebar-link href="{{ route('dashboard') }}" :active="request()->routeIs('dashboard')" icon="M3 10.5 12 3l9 7.5M5.5 9v11h13V9M9 20v-6h6v6">Dashboard</x-sidebar-link>
        <x-sidebar-link href="{{ route('password-enrollment.create') }}" :active="request()->routeIs('password-enrollment.*')" icon="M12 15v2m-6 4h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2Zm2-11V7a4 4 0 1 1 8 0v2">Account Security</x-sidebar-link>
        <p class="px-3 pb-2 pt-6 text-[10px] font-extrabold uppercase tracking-[.16em] text-gray-400 dark:text-gray-500">Customer management</p>
        <x-sidebar-link href="{{ route('crm.leads.index') }}" :active="request()->routeIs('crm.leads.*')" icon="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m6-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-1v6m3-3h-6">Leads</x-sidebar-link>
        <x-sidebar-link href="{{ route('crm.leads.create') }}" :active="request()->routeIs('crm.leads.create')" icon="M12 5v14m-7-7h14">Add Lead</x-sidebar-link>
        <x-sidebar-link href="{{ route('contacts.index') }}" :active="request()->routeIs('contacts.*')" icon="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m6-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8">Contacts 360°</x-sidebar-link>
        <x-sidebar-link href="{{ route('contacts.create') }}" :active="request()->routeIs('contacts.create')" icon="M12 5v14m-7-7h14">Add Contact</x-sidebar-link>
        <x-sidebar-link href="{{ route('crm.leave-and-license.index') }}" :active="request()->routeIs('crm.leave-and-license.index')" icon="M8 3h8l4 4v14H4V3h4Zm0 0v5h8V3M8 13h8m-8 4h8">Leave &amp; Licence Workspace</x-sidebar-link>
        <x-sidebar-link href="{{ route('crm.leave-and-license.sop') }}" :active="request()->routeIs('crm.leave-and-license.sop')" icon="M8 3h8l4 4v14H4V3h4Zm0 0v5h8V3M8 13h8m-8 4h8">Leave &amp; Licence SOP</x-sidebar-link>
        <p class="px-3 pb-2 pt-6 text-[10px] font-extrabold uppercase tracking-[.16em] text-gray-400 dark:text-gray-500">Property inventory</p>
        <x-sidebar-link href="{{ route('inventory.projects.index') }}" :active="request()->routeIs('inventory.projects.*')" icon="M3 7h18M5 7v13h14V7M9 7V4h6v3M9 12h6M9 16h6">Projects</x-sidebar-link>
        <x-sidebar-link href="{{ route('inventory.projects.create') }}" :active="request()->routeIs('inventory.projects.create')" icon="M12 5v14m-7-7h14">Add Project</x-sidebar-link>
        <x-sidebar-link href="{{ route('inventory.properties.index') }}" :active="request()->routeIs('inventory.properties.*')" icon="M3 10.5 12 3l9 7.5V21H3V10.5ZM9 21v-6h6v6">Properties</x-sidebar-link>
        <x-sidebar-link href="{{ route('inventory.properties.create') }}" :active="request()->routeIs('inventory.properties.create')" icon="M12 5v14m-7-7h14">Add Property</x-sidebar-link>
        <p class="px-3 pb-2 pt-6 text-[10px] font-extrabold uppercase tracking-[.16em] text-gray-400 dark:text-gray-500">People</p>
        <x-sidebar-link href="{{ route('hr.employees.index') }}" :active="request()->routeIs('hr.employees.*')" icon="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m6-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-1v6m3-3h-6">Employees</x-sidebar-link>
    </nav>
    <div class="shrink-0 border-t border-gray-100 px-5 py-4 dark:border-gray-700">
        <div class="flex items-center gap-2.5">
            <span class="grid h-8 w-8 place-items-center rounded-lg bg-primary-50 text-xs font-extrabold text-primary-700 dark:bg-primary-900/30 dark:text-primary-300">PF</span>
            <div class="min-w-0"><p class="truncate text-xs font-bold text-gray-700 dark:text-gray-200">Omni 360°</p><p class="text-[10px] text-gray-400">Property Finder Real Estate workspace</p></div>
        </div>
    </div>
</aside>

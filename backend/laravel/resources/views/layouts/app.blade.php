{{-- resources/views/layouts/app.blade.php --}}
<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}"
      x-data="{
          sidebarOpen: false,
          darkMode: document.documentElement.classList.contains('dark'),
          init() {
              this.$watch('darkMode', (enabled) => {
                  document.documentElement.classList.toggle('dark', enabled);
                  try { localStorage.setItem('pfre-theme', enabled ? 'dark' : 'light'); } catch (error) {}
              });
          }
      }"
      :class="{ 'dark': darkMode }">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title', 'Omni 360°') | Property Finder Real Estate</title>
    <script>
        (() => {
            try {
                const savedTheme = localStorage.getItem('pfre-theme');
                if (savedTheme === 'dark' || savedTheme === 'light') {
                    document.documentElement.classList.toggle('dark', savedTheme === 'dark');
                }
            } catch (error) {
                // Keep the default light theme when browser storage is unavailable.
            }
        })();
    </script>
    <link rel="preconnect" href="https://fonts.bunny.net">
    <link href="https://fonts.bunny.net/css?family=montserrat:400,500,600,700,800" rel="stylesheet" />
    @vite(['resources/css/app.css'])
    @stack('styles')
</head>
<body class="font-sans antialiased bg-gray-50 text-gray-900 dark:bg-gray-900 dark:text-gray-100">
    <button type="button" x-cloak x-show="sidebarOpen" @click="sidebarOpen = false"
            class="fixed inset-0 z-40 bg-gray-900/50 lg:hidden" aria-label="Close navigation"></button>
    @include('layouts.partials.sidebar')
    <div class="flex min-h-screen flex-col lg:pl-64">
        @include('layouts.partials.topnav')
        <main class="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6 lg:p-8">
            @if (session('success'))
                <x-alert type="success" :message="session('success')" dismissible />
            @endif
            @if (session('error'))
                <x-alert type="error" :message="session('error')" dismissible />
            @endif
            @yield('content')
        </main>
        @include('layouts.partials.footer')
    </div>
    @vite(['resources/js/app.js'])
    <script defer src="https://cdn.jsdelivr.net/npm/alpinejs@3.x.x/dist/cdn.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
    @stack('scripts')
</body>
</html>
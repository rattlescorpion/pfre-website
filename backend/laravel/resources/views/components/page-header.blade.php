@props(['eyebrow' => null, 'title' => '', 'description' => null])
<header class="pfre-page-header">
    <div class="min-w-0">
        @if ($eyebrow)
            <p class="pfre-page-eyebrow">{{ $eyebrow }}</p>
        @endif
        <h1 class="pfre-page-title">{{ $title }}</h1>
        @if ($description)
            <p class="pfre-page-description">{{ $description }}</p>
        @endif
    </div>
    @if (trim($slot))
        <div class="flex shrink-0 flex-wrap items-center gap-3">{{ $slot }}</div>
    @endif
</header>
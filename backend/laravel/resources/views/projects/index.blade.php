@extends('layouts.app')
@section('title', 'Projects 360°')
@section('content')
<div class="pfre-page space-y-6">
    <x-page-header eyebrow="OMNI 360° · INVENTORY" title="Projects 360°" description="Manage parent projects, developer details and shared location records.">
        <a href="{{ route('inventory.projects.create') }}" class="pfre-btn-primary">＋ Add Project</a>
    </x-page-header>
    <section class="pfre-card p-4">
        <form method="GET" action="{{ route('inventory.projects.index') }}" class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_220px_auto]">
            <input name="search" value="{{ $search }}" type="search" placeholder="Search project, developer, RERA or location" class="pfre-form-control">
            <select name="status" class="pfre-form-control"><option value="">All statuses</option>@foreach(['unknown'=>'Unknown','planning'=>'Planning','under_construction'=>'Under construction','ready'=>'Ready','completed'=>'Completed','on_hold'=>'On hold','archived'=>'Archived'] as $key=>$label)<option value="{{ $key }}" @selected($status===$key)>{{ $label }}</option>@endforeach</select>
            <div class="flex gap-2"><button class="pfre-btn-primary" type="submit">Apply</button><a class="pfre-btn-secondary" href="{{ route('inventory.projects.index') }}">Clear</a></div>
        </form>
    </section>
    <section class="pfre-card overflow-hidden">
        <div class="border-b border-gray-100 px-5 py-4 dark:border-gray-700"><h2 class="font-bold">Project register</h2><p class="mt-1 text-xs text-gray-500">{{ $projects->total() }} projects found · page {{ $projects->currentPage() }} of {{ $projects->lastPage() }}</p></div>
        <div class="overflow-x-auto"><table class="pfre-table"><thead class="pfre-table-heading"><tr><th class="pfre-table-cell">Project</th><th class="pfre-table-cell">Developer / RERA</th><th class="pfre-table-cell">Location</th><th class="pfre-table-cell">Status</th><th class="pfre-table-cell">Action</th></tr></thead><tbody class="pfre-table-row">
        @forelse($projects as $project)
            <tr><td class="px-5 py-4"><a class="font-semibold text-primary-700 hover:underline dark:text-primary-300" href="{{ route('inventory.projects.show',$project->id) }}">{{ $project->name }}</a><p class="mt-1 text-xs text-gray-500 capitalize">{{ str_replace('_',' ',$project->project_type) }}</p></td><td class="px-5 py-4 text-sm">{{ $project->developer_name ?: '—' }}<p class="mt-1 text-xs text-gray-500">{{ $project->project_rera_id ?: 'RERA not recorded' }}</p></td><td class="px-5 py-4 text-sm">{{ $project->locality ?: '—' }}<p class="mt-1 text-xs text-gray-500">{{ $project->district ?: 'District not recorded' }}{{ $project->taluka ? ' · '.$project->taluka : '' }}{{ $project->village ? ' · '.$project->village : '' }}</p></td><td class="px-5 py-4 text-sm capitalize">{{ str_replace('_',' ',$project->project_status) }}</td><td class="px-5 py-4"><a class="font-semibold text-primary-700 hover:underline dark:text-primary-300" href="{{ route('inventory.projects.show',$project->id) }}">Open →</a></td></tr>
        @empty
            <tr><td colspan="5" class="pfre-empty-state"><p class="font-semibold">No projects found</p><p class="mt-1 text-sm">Create a parent project before adding its properties.</p><a class="pfre-btn-primary mt-4 inline-flex" href="{{ route('inventory.projects.create') }}">Add Project</a></td></tr>
        @endforelse
        </tbody></table></div>
        <div class="border-t border-gray-100 px-5 py-4 dark:border-gray-700">{{ $projects->links() }}</div>
    </section>
</div>
@endsection

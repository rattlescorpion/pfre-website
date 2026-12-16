<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
@page { margin: 24px 22px 32px; }
body { font-family: DejaVu Sans, sans-serif; color: #172033; font-size: 8px; }
h1 { font-size: 16px; margin: 0 0 4px; color: #1155CC; }
.meta { color: #64748b; font-size: 8px; margin-bottom: 12px; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
th { background: #eaf1ff; color: #173b78; font-size: 7px; text-align: left; }
th, td { border: 1px solid #cbd5e1; padding: 5px 4px; vertical-align: top; word-wrap: break-word; }
tr:nth-child(even) td { background: #f8fafc; }
.empty { padding: 22px; text-align: center; border: 1px dashed #94a3b8; color: #64748b; }
.footer { position: fixed; bottom: -18px; left: 0; right: 0; text-align: right; color: #64748b; font-size: 7px; }
</style>
</head>
<body>
<h1>Property Ownership & Contact Register</h1>
<div class="meta">Property Finder Real Estate · Generated {{ $generatedAt->format('d M Y, h:i A') }} · {{ $rows->count() }} relationship record(s)</div>
@if($truncated)
<div class="meta">This export reached its row limit. Apply filters or export in smaller groups to ensure all records are included.</div>
@endif
@if($rows->isEmpty())
<div class="empty">No active property-contact relationships are available for export.</div>
@else
<table>
<thead><tr>
<th style="width:9%">Project</th><th style="width:8%">Society</th><th style="width:8%">Building / Wing</th><th style="width:5%">Floor</th><th style="width:5%">Flat</th><th style="width:13%">Property Address</th><th style="width:9%">Contact Name</th><th style="width:7%">Relationship</th><th style="width:8%">Mobile</th><th style="width:9%">Email</th><th style="width:5%">Share</th><th style="width:7%">Area</th><th style="width:7%">RERA No.</th>
</tr></thead>
<tbody>
@foreach($rows as $row)
<tr>
<td>{{ $row->project_name ?: 'Not linked' }}</td>
<td>{{ $row->society_name ?: '—' }}</td>
<td>{{ trim(($row->building_name ?: '') . (($row->building_code ?? '') !== '' ? ' / ' . $row->building_code : '')) ?: '—' }}</td>
<td>{{ $row->floor_label ?: ($row->floor_number ?: ($row->property_floor ?: '—')) }}</td>
<td>{{ $row->flat_number ?: '—' }}</td>
<td>{{ trim(($row->property_address ?: '') . (($row->locality ?? '') !== '' ? ', ' . $row->locality : '')) ?: '—' }}</td>
<td>{{ $row->contact_name ?: '—' }}</td>
<td>{{ str_replace('_', ' ', $row->relationship_type ?: '—') }}</td>
<td>{{ $row->mobile_number ?: '—' }}</td>
<td>{{ $row->email_address ?: '—' }}</td>
<td>{{ $row->ownership_percentage === null ? '—' : rtrim(rtrim(number_format((float) $row->ownership_percentage, 4, '.', ''), '0'), '.') . '%' }}</td>
<td>{{ $row->carpet_area ? $row->carpet_area . ' ' . ($row->configuration_area_unit ?: $row->area_type ?: 'sq. ft.') : ($row->built_up_area ? $row->built_up_area . ' ' . ($row->area_type ?: 'sq. ft.') : '—') }}</td>
<td>{{ $row->building_rera_id ?: ($row->project_rera_id ?: ($row->property_rera_id ?: '—')) }}</td>
</tr>
@endforeach
</tbody>
</table>
@endif
<div class="footer">Confidential business record · PFRE</div>
</body>
</html>

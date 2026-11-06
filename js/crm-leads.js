(function () {
'use strict';
const API='/api/leads'; const TEAM_API='/api/team-directory'; let leads=[], teamMembers=[], teamLoadError='', currentRole='admin'; let statusFilter='all', localityFilter='all', followUpFilter='all', searchQuery='', loading=false; let featureStatus={followUpScheduling:false,activityHistory:false};
const $=id=>document.getElementById(id);
const esc=v=>window.pfreSecurity?.escapeHTML?window.pfreSecurity.escapeHTML(String(v??'')):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function notify(m,t){if(window.showToast)window.showToast(m,t||'info');else alert(m);}
async function request(method,body){const r=await fetch(API,{method,credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const d=await r.json().catch(()=>({}));if(!r.ok||d.success!==true)throw new Error(d.error||'Server operation failed.');return d;}
function metrics(){ $('statTotalLeads').textContent=leads.length;$('statNewLeads').textContent=leads.filter(x=>x.stage==='new').length;$('statSiteVisits').textContent=leads.filter(x=>x.stage==='visit_scheduled').length;$('statClosedDeals').textContent=leads.filter(x=>['closed','negotiation'].includes(x.stage)).length;$('leadCounterBadge').textContent=leads.filter(x=>!['lost','closed'].includes(x.stage)).length+' active leads';}
function localityOptions(){const s=$('localityFilterSelect');if(!s)return;const old=localityFilter,vals=[...new Set(leads.map(x=>x.locality).filter(Boolean))].sort();s.innerHTML='<option value="all">all micro-markets</option>'+vals.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');s.value=vals.includes(old)?old:'all';localityFilter=s.value;}
function matchesFollowUpFilter(lead){
if(followUpFilter==='all')return true;
const active=!['closed','lost'].includes(lead.stage);
if(followUpFilter==='unscheduled')return active&&!lead.followUpAt;
if(!active||!lead.followUpAt)return false;
const time=new Date(lead.followUpAt);if(Number.isNaN(time.getTime()))return false;
const now=new Date(),start=new Date(now.getFullYear(),now.getMonth(),now.getDate()),tomorrow=new Date(start);tomorrow.setDate(tomorrow.getDate()+1);
const weekEnd=new Date(start);weekEnd.setDate(weekEnd.getDate()+7);
if(followUpFilter==='overdue')return time<now;
if(followUpFilter==='today')return time>=start&&time<tomorrow;
if(followUpFilter==='upcoming')return time>=tomorrow&&time<weekEnd;
return true;
}
function followUpState(value){if(!value)return '';const time=new Date(value).getTime();if(Number.isNaN(time))return 'Invalid follow-up date';const delta=time-Date.now();if(delta<0)return 'OVERDUE';if(delta<=24*60*60*1000)return 'DUE WITHIN 24 HOURS';return 'SCHEDULED';}
function localDateTimeValue(value){if(!value)return '';const d=new Date(value);if(Number.isNaN(d.getTime()))return '';const pad=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());}
function stageOptions(v){return [['new','new lead'],['contacted','contacted'],['visit_scheduled','site visit scheduled'],['negotiation','negotiation'],['closed','deal closed'],['lost','dropped / lost']].map(([k,n])=>'<option value="'+k+'"'+(k===v?' selected':'')+'>'+n+'</option>').join('');}
function teamOptions(selected){return '<option value="">Unassigned</option>'+teamMembers.filter(m=>m.status==='active').map(m=>'<option value="'+esc(m.id)+'"'+(String(m.id)===String(selected||'')?' selected':'')+'>'+esc(m.fullName)+' ('+esc(m.employeeCode)+')</option>').join('');}
async function loadCurrentRole(){const r=await fetch('/api/auth/session',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});const d=await r.json().catch(()=>({}));if(!r.ok||d.success!==true)throw new Error(d.message||'Your sign-in session could not be verified.');currentRole=String(d.user?.role||'');if(!['super_admin','admin','agent'].includes(currentRole))throw new Error('Your account does not have CRM access.');const owner=currentRole==='super_admin';const agent=currentRole==='agent';$('openNewLeadModalBtn')?.classList.toggle('d-none',agent);$('exportLeadsCsvBtn')?.classList.toggle('d-none',false);if(agent){const assignment=$('nlAssignedTo')?.closest('.form-group');if(assignment)assignment.classList.add('d-none');}}
async function loadTeamMembers(){const r=await fetch(TEAM_API,{method:'GET',credentials:'same-origin',cache:'no-store'});const d=await r.json().catch(()=>({}));if(!r.ok||d.success!==true)throw new Error(d.error||'Team Directory could not be loaded.');teamMembers=Array.isArray(d.teamMembers)?d.teamMembers:[];teamLoadError='';const formSelect=$('nlAssignedTo');if(formSelect){formSelect.innerHTML=teamOptions('');formSelect.disabled=false;}}

function reportFilterOptions(){
 const staff=$('performanceReportStaff'),locality=$('performanceReportLocality');
 if(!staff||!locality)return;
 const oldStaff=staff.value||'all',oldLocality=locality.value||'all';
 const staffNames=[...new Set(leads.map(l=>String(l.assignedTo||'Unassigned').trim()||'Unassigned'))].sort((a,b)=>a.localeCompare(b));
 const localities=[...new Set(leads.map(l=>String(l.locality||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 staff.innerHTML='<option value="all">All staff</option>'+staffNames.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');
 locality.innerHTML='<option value="all">All localities</option>'+localities.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');
 staff.value=staffNames.includes(oldStaff)?oldStaff:'all';locality.value=localities.includes(oldLocality)?oldLocality:'all';
}
function performanceLeads(){
 const from=$('performanceReportFrom')?.value||'',to=$('performanceReportTo')?.value||'',staff=$('performanceReportStaff')?.value||'all',locality=$('performanceReportLocality')?.value||'all';
 let fromDate=null,toExclusive=null;
 if(from){const [y,m,d]=from.split('-').map(Number);fromDate=new Date(y,m-1,d);}
 if(to){const [y,m,d]=to.split('-').map(Number);toExclusive=new Date(y,m-1,d+1);}
 return leads.filter(l=>{
  if(staff!=='all'&&(String(l.assignedTo||'Unassigned').trim()||'Unassigned')!==staff)return false;
  if(locality!=='all'&&String(l.locality||'').trim()!==locality)return false;
  if(fromDate||toExclusive){const created=new Date(l.createdAt);if(Number.isNaN(created.getTime()))return false;if(fromDate&&created<fromDate)return false;if(toExclusive&&created>=toExclusive)return false;}
  return true;
 });
}
function renderLeadPerformance(){
 const report=performanceLeads(),total=report.length,closed=report.filter(l=>l.stage==='closed').length,active=report.filter(l=>!['closed','lost'].includes(l.stage)).length;
 const rate=total?Math.round(closed/total*100):0;
 $('performanceTotalLeads').textContent=total;$('performanceActiveLeads').textContent=active;$('performanceClosedLeads').textContent=closed;$('performanceConversionRate').textContent=rate+'%';
 $('leadPerformanceScope').textContent=total+' of '+leads.length+' loaded leads · '+new Date().toLocaleDateString('en-IN');
 const stageLabels={new:'New',contacted:'Contacted',visit_scheduled:'Site visit',negotiation:'Negotiation',closed:'Closed',lost:'Lost'};
 const counts=key=>{const map=new Map();report.forEach(l=>{const name=String(l[key]||'Other').trim()||'Other';map.set(name,(map.get(name)||0)+1);});return [...map.entries()].sort((a,b)=>b[1]-a[1]);};
 const renderBreakdown=items=>items.length?items.map(([name,count])=>'<div class="d-flex justify-between gap-2 border-bottom py-1"><span>'+esc(name)+'</span><strong>'+count+'</strong></div>').join(''):'<span class="text-muted">No records available.</span>';
 const stages=Object.keys(stageLabels).map(key=>[stageLabels[key],report.filter(l=>l.stage===key).length]).filter(x=>x[1]>0);
 $('performanceStageBreakdown').innerHTML=renderBreakdown(stages);
 $('performanceSourceBreakdown').innerHTML=renderBreakdown(counts('source').map(([name,count])=>[name.replace(/_/g,' '),count]));
 const monthStarts=[],current=new Date();for(let offset=5;offset>=0;offset--)monthStarts.push(new Date(current.getFullYear(),current.getMonth()-offset,1));
 const monthly=monthStarts.map(month=>{const next=new Date(month.getFullYear(),month.getMonth()+1,1);return [month.toLocaleDateString('en-IN',{month:'short',year:'2-digit'}),report.filter(l=>{const d=new Date(l.createdAt);return !Number.isNaN(d.getTime())&&d>=month&&d<next;}).length];});
 $('performanceMonthlyTrend').innerHTML=renderBreakdown(monthly);
 const staffMap=new Map();report.forEach(l=>{const name=String(l.assignedTo||'Unassigned').trim()||'Unassigned';if(!staffMap.has(name))staffMap.set(name,{total:0,active:0,closed:0});const row=staffMap.get(name);row.total++;if(l.stage==='closed')row.closed++;if(!['closed','lost'].includes(l.stage))row.active++;});
 const rows=[...staffMap.entries()].sort((a,b)=>b[1].total-a[1].total).map(([name,x])=>'<tr><td>'+esc(name)+'</td><td>'+x.total+'</td><td>'+x.active+'</td><td>'+x.closed+'</td><td>'+(x.total?Math.round(x.closed/x.total*100):0)+'%</td></tr>').join('');
 $('performanceStaffTable').innerHTML=rows||'<tr><td colspan="5" class="text-muted">No lead records available.</td></tr>';
}
function reportCsvQuote(value){let s=String(value??'');if(/^[\s]*[=+@\- \t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function downloadReportCsv(filename,headers,rows){
 const content=[headers,...rows].map(row=>row.map(reportCsvQuote).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob(['\uFEFF'+content],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=filename+'_'+Date.now()+'.csv';document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
}

function dailySummaryData(){
 const now=new Date(),start=new Date(now.getFullYear(),now.getMonth(),now.getDate()),end=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
 const createdToday=leads.filter(l=>{const d=new Date(l.createdAt);return !Number.isNaN(d.getTime())&&d>=start&&d<end;});
 const active=leads.filter(l=>!['closed','lost'].includes(l.stage)),closed=leads.filter(l=>l.stage==='closed');
 const validFollowUps=leads.filter(l=>!['closed','lost'].includes(l.stage)&&l.followUpAt&&Number.isFinite(new Date(l.followUpAt).getTime()));
 const dueToday=featureStatus.followUpScheduling?validFollowUps.filter(l=>new Date(l.followUpAt)>=start&&new Date(l.followUpAt)<end):null;
 const overdue=featureStatus.followUpScheduling?validFollowUps.filter(l=>new Date(l.followUpAt)<now):null;
 return {generatedAt:now,createdToday:createdToday.length,active:active.length,closed:closed.length,dueToday:dueToday?.length??null,overdue:overdue?.length??null,total:leads.length};
}
function renderDailySummary(){
 const panel=$('dailyCrmSummary');if(!panel)return;
 if(loading){$('dailyCrmSummaryGenerated').textContent='Loading CRM data…';return;}
 const data=dailySummaryData();
 $('dailySummaryNewLeads').textContent=data.createdToday;
 $('dailySummaryActiveLeads').textContent=data.active;
 $('dailySummaryClosedLeads').textContent=data.closed;
 $('dailySummaryFollowUps').textContent=data.dueToday===null?'Unavailable':data.dueToday;
 $('dailyCrmSummaryGenerated').textContent='Generated '+data.generatedAt.toLocaleString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
 $('dailySummaryScope').textContent=data.total+' CRM lead records available to this account. Follow-up counts require the approved follow-up database structure; revenue and deal values are not included.';
}
function exportDailySummary(){
 if(loading){notify('Please wait until CRM data has loaded.');return;}
 const data=dailySummaryData(),stamp=data.generatedAt.toLocaleString('en-IN');
 const rows=[
 ['Generated at',stamp],
 ['Lead records available to this account',data.total],
 ['New leads created today',data.createdToday],
 ['Active leads (current status)',data.active],
 ['Closed leads (current status)',data.closed],
 ['Follow-ups due today',data.dueToday===null?'Unavailable - database structure not detected':data.dueToday],
 ['Overdue follow-ups',data.overdue===null?'Unavailable - database structure not detected':data.overdue]
 ];
 downloadReportCsv('pfre_daily_crm_summary',['Summary item','Value'],rows);
}

function exportPerformanceReport(){
 const report=performanceLeads();if(!report.length){notify('No leads match the report filters.');return;}
 const closed=report.filter(l=>l.stage==='closed').length,active=report.filter(l=>!['closed','lost'].includes(l.stage)).length,rows=[
 ['Metric','Total leads',report.length],['Metric','Active leads',active],['Metric','Closed leads',closed],['Metric','Lead conversion rate',Math.round(closed/report.length*100)+'%']
 ];
 const addGroup=(label,key)=>{const map=new Map();report.forEach(l=>{const value=String(l[key]||'Other').trim()||'Other';map.set(value,(map.get(value)||0)+1);});[...map.entries()].sort((a,b)=>b[1]-a[1]).forEach(([name,count])=>rows.push([label,name,count]));};
 addGroup('Stage','stage');addGroup('Source','source');downloadReportCsv('pfre_lead_performance_report',['Report section','Name','Lead count'],rows);
}
function exportStaffPerformanceReport(){
 const report=performanceLeads();if(!report.length){notify('No leads match the report filters.');return;}
 const groups=new Map();report.forEach(l=>{const name=String(l.assignedTo||'Unassigned').trim()||'Unassigned';if(!groups.has(name))groups.set(name,{total:0,active:0,closed:0});const x=groups.get(name);x.total++;if(l.stage==='closed')x.closed++;if(!['closed','lost'].includes(l.stage))x.active++;});
 const rows=[...groups.entries()].sort((a,b)=>b[1].total-a[1].total).map(([name,x])=>[name,x.total,x.active,x.closed,Math.round(x.closed/x.total*100)+'%']);
 downloadReportCsv('pfre_staff_performance_report',['Assigned staff','Total leads','Active leads','Closed leads','Conversion rate'],rows);
}
function showActivityTimeline(leadId,activities){
const lead=leads.find(x=>x.id===leadId);
const backdrop=document.createElement('div');backdrop.className='modal-backdrop';backdrop.style.display='flex';backdrop.style.zIndex='1200';backdrop.setAttribute('role','presentation');
const card=document.createElement('section');card.className='modal-card';card.style.maxWidth='680px';card.style.width='min(680px,94vw)';card.style.maxHeight='80vh';card.style.overflowY='auto';card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-labelledby','leadActivityTitle');
const header=document.createElement('div');header.className='d-flex justify-between items-center mb-3';
const title=document.createElement('h2');title.id='leadActivityTitle';title.className='text-md fw-bold mb-0';title.textContent='Activity timeline — '+(lead?.name||leadId);
const close=document.createElement('button');close.type='button';close.className='btn btn-outline btn-sm';close.textContent='Close';close.setAttribute('aria-label','Close activity timeline');
header.append(title,close);card.append(header);
const intro=document.createElement('p');intro.className='text-xs text-muted';intro.textContent=activities.length+' recorded activities · newest first';card.append(intro);
const list=document.createElement('ol');list.className='list-unstyled';list.style.padding='0';list.style.margin='0';
const labels={note:'Note',call:'Phone call',whatsapp:'WhatsApp',email:'Email',meeting:'Meeting',stage_change:'Stage change',follow_up_set:'Follow-up scheduled',follow_up_completed:'Follow-up completed'};
activities.forEach(activity=>{
const item=document.createElement('li');item.className='border rounded p-3 mb-2';
const row=document.createElement('div');row.className='d-flex justify-between flex-wrap gap-2 mb-1';
const kind=document.createElement('strong');kind.textContent=labels[activity.type]||String(activity.type||'Activity').replace(/_/g,' ');
const date=document.createElement('time');const parsed=new Date(activity.createdAt);date.className='text-xxs text-muted';date.textContent=Number.isNaN(parsed.getTime())?'Date unavailable':parsed.toLocaleString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
row.append(kind,date);const detail=document.createElement('p');detail.className='text-sm mb-1';detail.style.whiteSpace='pre-wrap';detail.textContent=activity.details||'No details supplied';
const author=document.createElement('p');author.className='text-xxs text-muted mb-0';author.textContent='Recorded by '+(activity.createdByEmail||'staff member');
item.append(row,detail,author);list.append(item);
});
if(!activities.length){const empty=document.createElement('p');empty.className='text-sm text-muted';empty.textContent='No activity has been recorded for this lead yet.';list.append(empty);}
card.append(list);backdrop.append(card);
const dismiss=()=>backdrop.remove();close.addEventListener('click',dismiss);backdrop.addEventListener('click',e=>{if(e.target===backdrop)dismiss();});
const keyHandler=e=>{if(e.key==='Escape'){dismiss();document.removeEventListener('keydown',keyHandler);}};
document.addEventListener('keydown',keyHandler);document.body.append(backdrop);close.focus();
}
function renderFollowUpDashboard(){
const panel=$('followUpDashboard');if(!panel)return;
panel.hidden=!featureStatus.followUpScheduling;
if(panel.hidden)return;
const now=new Date(),start=new Date(now.getFullYear(),now.getMonth(),now.getDate()),tomorrow=new Date(start);tomorrow.setDate(tomorrow.getDate()+1);
const weekEnd=new Date(start);weekEnd.setDate(weekEnd.getDate()+7);
const active=leads.filter(l=>!['closed','lost'].includes(l.stage)&&l.followUpAt&&Number.isFinite(new Date(l.followUpAt).getTime()));
const overdue=active.filter(l=>new Date(l.followUpAt)<now).sort((a,b)=>new Date(a.followUpAt)-new Date(b.followUpAt));
const today=active.filter(l=>new Date(l.followUpAt)>=now&&new Date(l.followUpAt)<tomorrow).sort((a,b)=>new Date(a.followUpAt)-new Date(b.followUpAt));
const upcoming=active.filter(l=>new Date(l.followUpAt)>=tomorrow&&new Date(l.followUpAt)<weekEnd).sort((a,b)=>new Date(a.followUpAt)-new Date(b.followUpAt));
$('followUpTodayCount').textContent=today.length;$('followUpOverdueCount').textContent=overdue.length;$('followUpUpcomingCount').textContent=upcoming.length;
const renderItems=items=>items.length?items.slice(0,8).map(l=>'<div class="border rounded p-2 mb-2"><strong>'+esc(l.name)+'</strong><div class="text-xxs text-muted">'+esc(l.locality||'Location not specified')+' · '+esc(l.assignedTo||'Unassigned')+'</div><div class="text-xxs">'+esc(new Date(l.followUpAt).toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}))+'</div><div class="text-xxs">'+esc(l.followUpNote||'No note added')+'</div></div>').join(''):'<p class="text-muted">No follow-ups in this group.</p>';
$('followUpTodayList').innerHTML=renderItems(today);$('followUpOverdueList').innerHTML=renderItems(overdue);$('followUpUpcomingList').innerHTML=renderItems(upcoming);
const groups=new Map();active.forEach(l=>{const key=l.assignedTo||'Unassigned';groups.set(key,(groups.get(key)||0)+1);});
const summary=[...groups.entries()].sort((a,b)=>b[1]-a[1]).map(([name,count])=>'<span class="d-inline-block border rounded p-2 mr-2 mb-2">'+esc(name)+': <strong>'+count+'</strong></span>').join('');
$('followUpStaffSummary').innerHTML=summary||'<span class="text-muted">No scheduled follow-ups.</span>';
$('followUpDashboardUpdated').textContent='Updated '+now.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})+' · '+active.length+' active scheduled follow-ups';
}
function updateFeatureStatus(){
const table=$('leadsTableBody')?.closest('.table-responsive')?.parentElement;
if(!table)return;
let status=$('crmFeatureStatus');
if(!status){status=document.createElement('p');status.id='crmFeatureStatus';status.className='text-xs text-muted mb-3';table.parentElement.insertBefore(status,table);}
const follow=featureStatus.followUpScheduling?'database fields detected':'waiting for approved database migration';
const history=featureStatus.activityHistory?'activity table detected':'waiting for approved database migration';
status.textContent='CRM follow-up scheduling: '+follow+'. Activity history: '+history+'. Follow-up controls and activity actions are enabled only when the required database structures are available.';
}
function render(){const tb=$('leadsTableBody');if(!tb)return;metrics();renderLeadPerformance();updateFeatureStatus();renderFollowUpDashboard();renderDailySummary();if(loading){tb.innerHTML='<tr><td colspan="9" class="text-center py-6">Loading leads from PostgreSQL…</td></tr>';return;}
const list=leads.filter(l=>(statusFilter==='all'||l.stage===statusFilter)&&(localityFilter==='all'||l.locality===localityFilter)&&matchesFollowUpFilter(l)&&(!searchQuery||[l.name,l.phone,l.email,l.locality,l.assignedTo,l.notes,l.intent,l.source].some(v=>String(v||'').toLowerCase().includes(searchQuery.toLowerCase()))));
if(!list.length){tb.innerHTML='<tr><td colspan="9" class="text-center py-6">'+(leads.length?'No matching leads found.':'No saved leads yet. Use New Lead to create your first record.')+'</td></tr>';return;}
tb.innerHTML=list.map(l=>{const d=new Date(l.createdAt),date=Number.isNaN(d.getTime())?'—':d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}),updated=new Date(l.updatedAt),updatedLabel=Number.isNaN(updated.getTime())?'—':updated.toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}),phone=String(l.phone||''),wa='https://wa.me/'+phone.replace(/[^0-9]/g,'')+'?text='+encodeURIComponent('Hello '+l.name+', following up from Property Finder Real Estate regarding your property enquiry.');
return '<tr><td><strong class="d-block">'+esc(l.name)+'</strong><span class="text-xxs text-muted">ID: '+esc(l.id)+'</span></td><td><a href="tel:'+esc(phone)+'" class="text-blue d-block">'+esc(phone)+'</a><span class="text-xxs text-muted">'+esc(l.email||'no email')+'</span></td><td>'+esc(l.intent)+'</td><td><strong>'+esc(l.locality||'Not specified')+'</strong><br><span class="text-xxs text-muted">'+esc(l.budget||'budget open')+'</span></td><td><select class="form-control" data-stage="'+esc(l.id)+'">'+stageOptions(l.stage)+'</select></td><td><span class="text-xxs">'+esc((l.source||'other').replace(/_/g,' '))+'</span></td><td>'+esc(date)+'</td><td><span class="text-xxs text-muted">Updated: '+esc(updatedLabel)+'</span></td><td><div class="d-grid gap-1" style="min-width:170px"><textarea class="form-control" rows="2" maxlength="10000" data-notes="'+esc(l.id)+'" aria-label="Lead notes" placeholder="Lead notes">'+esc(l.notes||'')+'</textarea>'+(currentRole==='agent'?'':'<select class="form-control" data-assignee="'+esc(l.id)+'" aria-label="Assigned team member">'+teamOptions(l.assignedTeamMemberId)+'</select>')+'<button type="button" class="btn btn-primary btn-sm" data-save="'+esc(l.id)+'">'+(currentRole==='agent'?'Save stage / notes':'Save stage / notes / assignment')+'</button><div class="d-flex gap-1"><a class="btn btn-green-inline btn-sm" href="'+esc(wa)+'" target="_blank" rel="noopener noreferrer">WhatsApp</a><a class="btn btn-outline btn-sm" href="tel:'+esc(phone)+'">Call</a>'+(featureStatus.followUpScheduling?'<div class="border rounded p-2"><label class="text-xxs" for="fu-date-'+esc(l.id)+'">Next follow-up</label><div class="text-xxs '+(l.followUpAt&&new Date(l.followUpAt).getTime()<Date.now()?'text-red':'text-muted')+'" data-follow-up-state="'+esc(l.id)+'">'+esc(followUpState(l.followUpAt))+'</div><input class="form-control" type="datetime-local" id="fu-date-'+esc(l.id)+'" data-follow-up-date="'+esc(l.id)+'" value="'+esc(localDateTimeValue(l.followUpAt))+'"><input class="form-control mt-1" type="text" maxlength="1000" data-follow-up-note="'+esc(l.id)+'" value="'+esc(l.followUpNote||'')+'" placeholder="Follow-up note"><button class="btn btn-outline btn-sm mt-1" type="button" data-save-follow-up="'+esc(l.id)+'">Save follow-up</button><button class="btn btn-green-inline btn-sm mt-1" type="button" data-complete-follow-up="'+esc(l.id)+'">Complete follow-up</button></div>':'')+(featureStatus.activityHistory?'<div class="d-flex gap-1"><button class="btn btn-outline btn-sm" type="button" data-log-activity="'+esc(l.id)+'">Log activity</button><button class="btn btn-outline btn-sm" type="button" data-view-activity="'+esc(l.id)+'">History</button></div>':'')+(currentRole==='agent'?'':'<button class="btn btn-outline btn-sm text-red" type="button" data-archive="'+esc(l.id)+'">Archive</button>')+'</div></div></td></tr>';}).join('');
tb.querySelectorAll('[data-assignee]').forEach(s=>{s.disabled=Boolean(teamLoadError);if(teamLoadError)s.title='Assignment is unavailable because Team Directory could not be loaded. Existing assignment will be preserved.';});
tb.querySelectorAll('[data-save]').forEach(b=>b.addEventListener('click',async()=>{const id=b.dataset.save,stage=tb.querySelector('[data-stage="'+CSS.escape(id)+'"]').value,assignee=tb.querySelector('[data-assignee="'+CSS.escape(id)+'"]'),notes=tb.querySelector('[data-notes="'+CSS.escape(id)+'"]'),lead={stage,notes:notes?notes.value.trim():''};if(currentRole!=='agent'&&assignee&&!assignee.disabled)lead.assignedTeamMemberId=assignee.value;b.disabled=true;try{const d=await request('PATCH',{id,lead});leads=leads.map(l=>l.id===id?d.lead:l);render();notify('Lead stage and notes saved.','success');}catch(e){notify(e.message,'error');b.disabled=false;}}));
tb.querySelectorAll('[data-save-follow-up]').forEach(b=>b.addEventListener('click',async()=>{
const id=b.dataset.saveFollowUp,date=tb.querySelector('[data-follow-up-date="'+CSS.escape(id)+'"]'),note=tb.querySelector('[data-follow-up-note="'+CSS.escape(id)+'"]');
let followUpAt=null;
if(date?.value){const parsed=new Date(date.value);if(Number.isNaN(parsed.getTime())){notify('Enter a valid follow-up date and time.','error');return;}followUpAt=parsed.toISOString();}
b.disabled=true;
try{const d=await request('POST',{action:'follow_up',id,followUp:{followUpAt,followUpNote:note?.value.trim()||''}});leads=leads.map(l=>l.id===id?d.lead:l);render();notify(d.message||'Follow-up saved.','success');}
catch(e){notify(e.message,'error');b.disabled=false;}
}));
tb.querySelectorAll('[data-complete-follow-up]').forEach(b=>b.addEventListener('click',async()=>{
const id=b.dataset.completeFollowUp,lead=leads.find(x=>x.id===id);
if(!lead?.followUpAt){notify('This lead has no scheduled follow-up.','error');return;}
const outcome=prompt('Record the follow-up outcome (for example: spoke to client, no answer, visit arranged):');
if(outcome===null||!outcome.trim())return;
if(!confirm('Mark this follow-up as completed and save the outcome to activity history?'))return;
b.disabled=true;
try{const d=await request('POST',{action:'complete_follow_up',id,outcome:outcome.trim()});leads=leads.map(l=>l.id===id?d.lead:l);render();notify(d.message||'Follow-up completed.','success');}
catch(e){notify(e.message,'error');b.disabled=false;}
}));
tb.querySelectorAll('[data-log-activity]').forEach(b=>b.addEventListener('click',async()=>{
const id=b.dataset.logActivity;
const type=prompt('Activity type: note, call, whatsapp, email, meeting, stage_change, follow_up_set, follow_up_completed','call');
if(type===null)return;
const details=prompt('Enter a short summary of this activity:');
if(details===null||!details.trim())return;
b.disabled=true;
try{await request('POST',{action:'activity',id,activity:{type:type.trim().toLowerCase(),details:details.trim()}});notify('Lead activity recorded.','success');}
catch(e){notify(e.message,'error');}
finally{b.disabled=false;}
}));
tb.querySelectorAll('[data-view-activity]').forEach(b=>b.addEventListener('click',async()=>{
const id=b.dataset.viewActivity;b.disabled=true;
try{
const r=await fetch(API+'?activity=1&id='+encodeURIComponent(id),{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
const d=await r.json().catch(()=>({}));
if(!r.ok||d.success!==true)throw new Error(d.error||'Activity history could not be loaded.');
showActivityTimeline(id,Array.isArray(d.activities)?d.activities:[]);
}catch(e){notify(e.message,'error');}
finally{b.disabled=false;}
}));
tb.querySelectorAll('[data-archive]').forEach(b=>b.addEventListener('click',async()=>{const id=b.dataset.archive;if(!confirm('Archive this lead? The database record will be retained.'))return;b.disabled=true;try{await request('DELETE',{id});leads=leads.filter(l=>l.id!==id);render();notify('Lead archived.','success');}catch(e){notify(e.message,'error');b.disabled=false;}}));
}
async function load(){loading=true;render();try{const d=await request('GET');featureStatus={followUpScheduling:d.features?.followUpScheduling===true,activityHistory:d.features?.activityHistory===true};leads=Array.isArray(d.leads)?d.leads:[];localityOptions();reportFilterOptions();}catch(e){leads=[];notify(e.message+' Leads were not loaded from the database.','error');}finally{loading=false;render();}}
function csv(){if(!leads.length){notify('No saved leads to export.');return;}const quote=v=>{let s=String(v??'');if(/^[\s]*[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';},head=['LeadID','Name','Phone','Email','Intent','Locality','Budget','Stage','Source','AssignedTo','Notes','Created','LastUpdated'],rows=leads.map(l=>[l.id,l.name,l.phone,l.email,l.intent,l.locality,l.budget,l.stage,l.source,l.assignedTo,l.notes,l.createdAt,l.updatedAt].map(quote).join(',')),url=URL.createObjectURL(new Blob(['\uFEFF'+head.join(',')+'\r\n'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='pfre_crm_leads_'+Date.now()+'.csv';a.click();URL.revokeObjectURL(url);}
function bind(){document.querySelectorAll('[data-follow-up-filter]').forEach(b=>b.addEventListener('click',()=>{
followUpFilter=b.dataset.followUpFilter||'all';
document.querySelectorAll('[data-follow-up-filter]').forEach(x=>{const selected=x===b;x.classList.toggle('active',selected);x.setAttribute('aria-pressed',selected?'true':'false');});
render();
}));
['performanceReportFrom','performanceReportTo','performanceReportStaff','performanceReportLocality'].forEach(id=>$(id)?.addEventListener('change',render));
 $('exportPerformanceCsvBtn')?.addEventListener('click',exportPerformanceReport);
 $('exportDailySummaryCsvBtn')?.addEventListener('click',exportDailySummary);
 $('exportStaffPerformanceCsvBtn')?.addEventListener('click',exportStaffPerformanceReport);
 $('resetPerformanceFiltersBtn')?.addEventListener('click',()=>{['performanceReportFrom','performanceReportTo'].forEach(id=>{if($(id))$(id).value='';});if($('performanceReportStaff'))$('performanceReportStaff').value='all';if($('performanceReportLocality'))$('performanceReportLocality').value='all';render();});
 $('leadSearchInput')?.addEventListener('input',e=>{searchQuery=e.target.value.trim();render();});$('localityFilterSelect')?.addEventListener('change',e=>{localityFilter=e.target.value;render();});document.querySelectorAll('[data-status-filter]').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('[data-status-filter]').forEach(x=>x.classList.remove('active'));b.classList.add('active');statusFilter=b.dataset.statusFilter;render();}));
const modal=$('newLeadModal');$('openNewLeadModalBtn')?.addEventListener('click',()=>{if(modal)modal.style.display='flex';});['closeLeadModalBtn','cancelLeadModalBtn'].forEach(id=>$(id)?.addEventListener('click',()=>{if(modal)modal.style.display='none';}));$('exportLeadsCsvBtn')?.addEventListener('click',csv);
$('leadEntryForm')?.addEventListener('submit',async function(e){e.preventDefault();const b=this.querySelector('[type=submit]'),lead={name:$('nlName').value.trim(),phone:$('nlPhone').value.trim(),email:$('nlEmail').value.trim(),intent:$('nlIntent').value,locality:$('nlLocality').value,budget:$('nlBudget').value.trim(),stage:$('nlStage').value,source:$('nlSource').value,notes:$('nlNotes').value.trim(),assignedTeamMemberId:$('nlAssignedTo')?.value||null};if(!lead.name||!lead.phone){notify('Name and phone number are required.','error');return;}b.disabled=true;try{const d=await request('POST',{lead});leads.unshift(d.lead);localityOptions();render();this.reset();if(modal)modal.style.display='none';notify('Lead saved to PostgreSQL.','success');}catch(err){notify(err.message+' The lead was not reported as saved.','error');}finally{b.disabled=false;}});}
document.addEventListener('DOMContentLoaded',async()=>{bind();try{await loadCurrentRole();if(currentRole!=='agent')await loadTeamMembers();else teamMembers=[];}catch(e){notify(e.message,'error');return;}load();});
})();
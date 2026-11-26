(function () {
  'use strict';

  const API = '/api/website/v1/crm/leads';
  const STAGES = ['new', 'contacted', 'visit_scheduled', 'negotiation', 'closed', 'lost'];
  const STAGE_LABELS = {
    new: 'new lead',
    contacted: 'contacted',
    visit_scheduled: 'site visit',
    negotiation: 'negotiation',
    closed: 'deal closed',
    lost: 'dropped / lost'
  };

  let leads = [];
  let statusFilter = 'all';
  let localityFilter = 'all';
  let searchQuery = '';
  let loading = false;

  const byId = function (id) { return document.getElementById(id); };
  const escapeHtml = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
    });
  };
  const stageClass = function (stage) {
    return ({
      new: 'badge-purple',
      contacted: 'badge-blue',
      visit_scheduled: 'badge-gold',
      negotiation: 'badge-amber',
      closed: 'badge-green',
      lost: 'badge-gray'
    })[stage] || 'badge-gray';
  };
  const showMessage = function (message, type) {
    if (typeof window.showToast === 'function') window.showToast(message, type || 'info');
    else window.alert(message);
  };
  const apiRequest = async function (url, options) {
    const response = await fetch(url, Object.assign({
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    }, options || {}));
    const result = await response.json().catch(function () { return {}; });
    if (!response.ok || result.success !== true) {
      const error = new Error(result.message || result.error || ('Request failed (' + response.status + ')'));
      error.status = response.status;
      throw error;
    }
    return result;
  };
  const formatDate = function (value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric'
    });
  };
  const formatFollowUp = function (value, legacyDate) {
    if (!value) return legacyDate ? formatDate(legacyDate) + ' (date only)' : '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true
    }) + ' IST';
  };
  const visibleLeads = function () {
    const q = searchQuery.toLowerCase();
    return leads.filter(function (lead) {
      if (statusFilter !== 'all' && lead.stage !== statusFilter) return false;
      if (localityFilter !== 'all' && (lead.locality || '') !== localityFilter) return false;
      if (!q) return true;
      return [lead.name, lead.phone, lead.email, lead.locality, lead.budget]
        .some(function (value) { return String(value || '').toLowerCase().includes(q); });
    });
  };
  function updateMetrics() {
    const active = leads.filter(function (lead) { return lead.stage !== 'lost' && lead.stage !== 'closed'; }).length;
    byId('statTotalLeads').textContent = leads.length;
    byId('statNewLeads').textContent = leads.filter(function (lead) { return lead.stage === 'new'; }).length;
    byId('statSiteVisits').textContent = leads.filter(function (lead) { return lead.stage === 'visit_scheduled'; }).length;
    byId('statClosedDeals').textContent = leads.filter(function (lead) { return lead.stage === 'closed' || lead.stage === 'negotiation'; }).length;
    byId('leadCounterBadge').textContent = active + ' active leads';
  }
  function renderLeads() {
    updateMetrics();
    const tbody = byId('leadsTableBody');
    const filtered = visibleLeads();
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="text-center py-6 text-muted">No matching leads found.</td></tr>';
      return;
    }
    tbody.innerHTML = filtered.map(function (lead) {
      const phone = String(lead.phone || '');
      const cleanPhone = phone.replace(/[^\d]/g, '');
      const waUrl = 'https://wa.me/' + cleanPhone + '?text=' + encodeURIComponent(
        'Hello ' + (lead.name || '') + ', following up from Property Finder Real Estate regarding your property enquiry.'
      );
      const options = STAGES.map(function (stage) {
        return '<option value="' + stage + '"' + (lead.stage === stage ? ' selected' : '') + '>' +
          escapeHtml(STAGE_LABELS[stage]) + '</option>';
      }).join('');
      return '<tr>' +
        '<td><strong class="d-block text-text">' + escapeHtml(lead.name) + '</strong><span class="text-xxs text-muted">ID: ' + escapeHtml(lead.id) + '</span></td>' +
        '<td><a href="tel:' + escapeHtml(phone) + '" class="text-blue d-block">' + escapeHtml(phone) + '</a><span class="text-xxs text-muted text-truncate d-block" style="max-width:130px;">' + escapeHtml(lead.email || 'no email') + '</span></td>' +
        '<td><span class="text-uppercase fw-bold">' + escapeHtml(lead.intent || 'buy') + '</span></td>' +
        '<td><strong class="d-block">' + escapeHtml(lead.locality || '—') + '</strong><span class="text-xxs text-muted">' + escapeHtml(lead.budget || 'budget open') + '</span></td>' +
        '<td><span class="badge ' + stageClass(lead.stage) + '">' + escapeHtml(STAGE_LABELS[lead.stage] || lead.stage) + '</span><select class="form-control text-xxs mt-1" data-stage-lead="' + escapeHtml(lead.id) + '" aria-label="Change lead stage">' + options + '</select></td>' +
        '<td><span class="text-muted text-xxs text-uppercase">' + escapeHtml(String(lead.source || 'manual').replace(/_/g, ' ')) + '</span></td>' +
        '<td class="text-muted">' + formatFollowUp(lead.follow_up_at_time, lead.follow_up_at) + '</td>' +
        '<td class="text-muted">' + formatDate(lead.created_at || lead.createdAt) + '</td>' +
        '<td class="text-right"><div class="d-flex justify-end gap-1">' +
        (lead.shareable_listing_text ? '<button type="button" class="btn btn-outline btn-sm py-1 px-2" data-copy-listing="' + escapeHtml(lead.id) + '" title="Copy approved property details">Copy details</button>' : '') +
        '<a href="' + waUrl + '" target="_blank" rel="noopener noreferrer" class="btn btn-green-inline btn-sm py-1 px-2" title="WhatsApp Chat">&#128172;</a>' +
        '<a href="tel:' + escapeHtml(phone) + '" class="btn btn-outline btn-sm py-1 px-2" title="Call Client">&#128222;</a>' +
        '<button type="button" class="btn btn-outline btn-sm py-1 px-2 text-red" data-delete-lead="' + escapeHtml(lead.id) + '" title="Archive Lead">&times;</button>' +
        '</div></td></tr>';
    }).join('');
  }
  async function loadLeads() {
    if (loading) return;
    loading = true;
    const tbody = byId('leadsTableBody');
    tbody.innerHTML = '<tr><td colspan="9" class="text-center py-6 text-muted">Loading leads from the secure database…</td></tr>';
    try {
      const result = await apiRequest(API + '?limit=200');
      leads = Array.isArray(result.data) ? result.data : [];
      renderLeads();
    } catch (error) {
      leads = [];
      updateMetrics();
      const message = error.status === 401 ? 'Your session has expired. Please sign in again.' :
        error.status === 403 ? 'Your account does not have permission to view CRM leads.' :
        'CRM leads could not be loaded: ' + error.message;
      tbody.innerHTML = '<tr><td colspan="9" class="text-center py-6 text-red">' + escapeHtml(message) +
        '<br><button type="button" class="btn btn-outline btn-sm mt-3" id="retryLeadLoadBtn">Retry</button></td></tr>';
      const retry = byId('retryLeadLoadBtn');
      if (retry) retry.addEventListener('click', loadLeads);
    } finally {
      loading = false;
    }
  }
  async function createLead(event) {
    event.preventDefault();
    const form = byId('leadEntryForm');
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      const payload = {
        name: byId('nlName').value.trim(),
        phone: byId('nlPhone').value.trim(),
        email: byId('nlEmail').value.trim() || null,
        intent: byId('nlIntent').value,
        locality: byId('nlLocality').value,
        budget: byId('nlBudget').value.trim() || null,
        stage: byId('nlStage').value,
        source: byId('nlSource').value,
        follow_up_at_time: byId('nlFollowUpAt').value ? new Date(byId('nlFollowUpAt').value).toISOString() : null,
        notes: byId('nlNotes').value.trim() || null
      };
      const result = await apiRequest(API, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      leads.unshift(result.data);
      renderLeads();
      form.reset();
      byId('newLeadModal').style.display = 'none';
      showMessage('Lead saved to the organisation database.', 'success');
    } catch (error) {
      showMessage('Lead was not saved: ' + error.message, 'error');
    } finally {
      submit.disabled = false;
    }
  }

  async function copyListingDetails(id) {
    const lead = leads.find(function (item) { return item.id === id; });
    const text = lead && typeof lead.shareable_listing_text === 'string' ? lead.shareable_listing_text : '';
    if (!text) {
      showMessage('No approved shareable property details are attached to this lead.', 'warning');
      return;
    }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const field = document.createElement('textarea');
        field.value = text;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand('copy');
        field.remove();
        if (!copied) throw new Error('Clipboard access is unavailable.');
      }
      showMessage('Approved property details copied. Owner and unit identifiers are excluded.', 'success');
    } catch (error) {
      showMessage('Could not copy property details: ' + error.message, 'error');
    }
  }
\n  async function updateStage(id, stage) {
    try {
      const result = await apiRequest(API + '/' + encodeURIComponent(id), {
        method: 'PATCH',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: stage })
      });
      leads = leads.map(function (lead) { return lead.id === id ? result.data : lead; });
      renderLeads();
      showMessage('Lead stage updated.', 'success');
    } catch (error) {
      showMessage('Lead stage was not updated: ' + error.message, 'error');
      await loadLeads();
    }
  }
  async function archiveLead(id) {
    if (!window.confirm('Archive this lead? It will be retained in the audit history.')) return;
    try {
      await apiRequest(API + '/' + encodeURIComponent(id), { method: 'DELETE' });
      leads = leads.filter(function (lead) { return lead.id !== id; });
      renderLeads();
      showMessage('Lead archived. The audit history is retained.', 'success');
    } catch (error) {
      showMessage('Lead could not be archived: ' + error.message, 'error');
    }
  }
  function exportCsv() {
    if (!leads.length) {
      showMessage('There are no leads to export.', 'info');
      return;
    }
    const headers = ['Lead ID', 'Name', 'Phone', 'Email', 'Intent', 'Locality', 'Budget', 'Stage', 'Source', 'Follow-up (IST)', 'Notes', 'Created'];
    const quote = function (value) { return '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"'; };
    const rows = leads.map(function (lead) {
      return [lead.id, lead.name, lead.phone, lead.email, lead.intent, lead.locality, lead.budget, lead.stage, lead.source, formatFollowUp(lead.follow_up_at_time, lead.follow_up_at), lead.notes, lead.created_at]
        .map(quote).join(',');
    });
    const blob = new Blob([[headers.join(','), rows.join('\r\n')].join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pfre_crm_leads_' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }
  async function loadNotifications() {
    const list = byId('crmNotificationsList');
    list.innerHTML = '<p class="text-sm text-muted">loading notifications...</p>';
    try {
      const result = await apiRequest('/api/website/v1/crm/notifications');
      const notifications = Array.isArray(result.data) ? result.data : [];
      const unread = notifications.filter(function (item) { return !item.read_at; }).length;
      byId('notificationUnreadCount').textContent = String(unread);
      if (!notifications.length) {
        list.innerHTML = '<div class="calc-widget p-4 text-center"><p class="text-sm fw-bold mb-1">you are all caught up</p><p class="text-xs text-muted mb-0">new CRM follow-up reminders will appear here.</p></div>';
        return;
      }
      list.innerHTML = notifications.map(function (item) {
        const created = item.created_at ? new Date(item.created_at) : null;
        const createdLabel = created && !Number.isNaN(created.getTime())
          ? created.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' IST'
          : '';
        return '<article class="calc-widget p-3">' +
          '<div class="d-flex justify-between items-center gap-2 mb-2">' +
            '<strong class="text-sm">' + escapeHtml(item.title || 'CRM notification') + '</strong>' +
            (item.read_at ? '<span class="badge badge-gray">read</span>' : '<span class="badge badge-blue">new</span>') +
          '</div>' +
          '<p class="text-sm mb-2">' + escapeHtml(item.body || '') + '</p>' +
          '<div class="d-flex justify-between items-center gap-2">' +
            '<span class="text-xs text-muted">' + escapeHtml(createdLabel) + '</span>' +
            (!item.read_at ? '<button type="button" class="btn btn-outline btn-sm" data-read-notification="' + escapeHtml(item.id) + '">mark as read</button>' : '') +
          '</div>' +
        '</article>';
      }).join('');
    } catch (error) {
      list.innerHTML = '<p class="text-sm text-red">notifications could not be loaded: ' + escapeHtml(error.message) + '</p>';
    }
  }

  async function markNotificationRead(id) {
    try {
      await apiRequest('/api/website/v1/crm/notifications/' + encodeURIComponent(id) + '/read', { method: 'PATCH' });
      await loadNotifications();
    } catch (error) {
      showMessage('Notification could not be marked as read: ' + error.message, 'error');
    }
  }

  function bindEvents() {
    byId('leadSearchInput').addEventListener('input', function (event) {
      searchQuery = event.target.value.trim();
      renderLeads();
    });
    byId('localityFilterSelect').addEventListener('change', function (event) {
      localityFilter = event.target.value;
      renderLeads();
    });
    document.querySelectorAll('[data-status-filter]').forEach(function (button) {
      button.addEventListener('click', function () {
        document.querySelectorAll('[data-status-filter]').forEach(function (item) { item.classList.remove('active'); });
        button.classList.add('active');
        statusFilter = button.getAttribute('data-status-filter');
        renderLeads();
      });
    });
    byId('leadsTableBody').addEventListener('click', function (event) {
      const copyButton = event.target.closest('[data-copy-listing]');
      if (copyButton) {
        copyListingDetails(copyButton.getAttribute('data-copy-listing'));
        return;
      }
      const button = event.target.closest('[data-delete-lead]');
      if (button) archiveLead(button.getAttribute('data-delete-lead'));
    });
    byId('leadsTableBody').addEventListener('change', function (event) {
      const select = event.target.closest('[data-stage-lead]');
      if (select) updateStage(select.getAttribute('data-stage-lead'), select.value);
    });
    byId('leadEntryForm').addEventListener('submit', createLead);
    byId('exportLeadsCsvBtn').addEventListener('click', exportCsv);
    const notificationsModal = byId('crmNotificationsModal');
    byId('openNotificationsBtn').addEventListener('click', function () {
      notificationsModal.style.display = 'flex';
      loadNotifications();
    });
    byId('closeNotificationsBtn').addEventListener('click', function () { notificationsModal.style.display = 'none'; });
    notificationsModal.addEventListener('click', function (event) {
      if (event.target === notificationsModal) notificationsModal.style.display = 'none';
    });
    byId('crmNotificationsList').addEventListener('click', function (event) {
      const button = event.target.closest('[data-read-notification]');
      if (button) markNotificationRead(button.getAttribute('data-read-notification'));
    });
    const modal = byId('newLeadModal');
    byId('openNewLeadModalBtn').addEventListener('click', function () { modal.style.display = 'flex'; });
    byId('closeLeadModalBtn').addEventListener('click', function () { modal.style.display = 'none'; });
    byId('cancelLeadModalBtn').addEventListener('click', function () { modal.style.display = 'none'; });
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindEvents();
    loadLeads();
  });
})();
(function () {
  'use strict';
  const KEY = 'pfre_crm_activity';
  const MAX_ITEMS = 100;
  let remoteItems = null;

  function read() {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(value) ? value : [];
    } catch (_) { return []; }
  }

  function escape(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function render() {
    const list = document.getElementById('crmActivityList');
    const count = document.getElementById('crmActivityCount');
    if (!list) return;
    const items = remoteItems || read();
    if (count) count.textContent = String(items.length);
    if (!items.length) {
      list.innerHTML = '<p class="text-xs text-muted">No activity recorded yet.</p>';
      return;
    }
    list.innerHTML = items.slice(0, 30).map(item => {
      const date = new Date(item.at);
      const dateText = Number.isNaN(date.getTime()) ? 'Date unavailable' :
        date.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      return '<article class="pfre-activity-item"><span class="pfre-activity-dot" aria-hidden="true"></span>' +
        '<div class="pfre-activity-copy"><strong>' + escape(item.title) + '</strong>' +
        '<p>' + escape(item.description) + '</p><small>' + escape(dateText) + '</small></div></article>';
    }).join('');
  }

  function log(type, title, description, leadId) {
    const item = {
      id: 'act-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
      type: String(type || 'update').slice(0, 40),
      title: String(title || 'CRM activity').slice(0, 120),
      description: String(description || '').slice(0, 240),
      leadId: String(leadId || '').slice(0, 80),
      at: new Date().toISOString()
    };
    const items = read();
    items.unshift(item);
    try {
      localStorage.setItem(KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
      window.dispatchEvent(new CustomEvent('pfre:activity-updated'));
      return true;
    } catch (_) {
      return false;
    }
  }

  async function logShared(type, description, leadId) {
    const response = await fetch('/api/leads', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ activity: {
        type: String(type || '').slice(0, 40),
        description: String(description || '').slice(0, 240),
        leadId: String(leadId || '').slice(0, 64)
      } })
    });
    let payload = {};
    try { payload = await response.json(); } catch (_) {}
    if (!response.ok || !payload.success) {
      throw new Error(payload.error || 'Could not save shared CRM activity.');
    }
    const refresh = await fetch('/api/leads', {
      method: 'GET', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Accept': 'application/json' }
    });
    if (refresh.ok) {
      const latest = await refresh.json();
      if (latest.success && Array.isArray(latest.activity)) setRemote(latest.activity);
    }
    return payload.activity;
  }

  function setRemote(items) {
    remoteItems = Array.isArray(items) ? items.slice(0, 30) : [];
    render();
  }

  window.pfreActivity = { log, logShared, render, setRemote, getRecent: () => (remoteItems || read()).slice(0, 30) };
  document.addEventListener('DOMContentLoaded', render);
  window.addEventListener('pfre:activity-updated', render);
})();
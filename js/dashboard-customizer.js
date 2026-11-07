(function () {
  'use strict';

  const STORAGE_KEY = 'pfre_dashboard_layout_v1';
  const WIDGETS = [
    { id: 'kpis', label: 'Performance cards', selector: '.stats-grid' },
    { id: 'database', label: 'Database status', selector: '#database-status-check' },
    { id: 'website', label: 'Website health', selector: '#website-health-check' },
    { id: 'backup', label: 'Backup status', selector: '#backup-status-check' },
    { id: 'inventory-audit', label: 'Property inventory audit', selector: '.inventory-audit-card' },
    { id: 'shortcuts', label: 'Quick shortcuts', selector: '.tools-row' },
    { id: 'charts', label: 'Charts and market insights', selector: '.charts-grid' },
    { id: 'recent-activity', label: 'Recent leads and event log', selector: '.bottom-grid' }
  ];

  function getDashboard() {
    return document.getElementById('view-dashboard');
  }

  function resolveWidgets() {
    const dashboard = getDashboard();
    if (!dashboard) return null;
    const items = {};
    WIDGETS.forEach(function (widget) {
      const anchor = dashboard.querySelector(widget.selector);
      if (!anchor) return;
      items[widget.id] = widget.id === 'database' || widget.id === 'website' || widget.id === 'backup'
        ? anchor.closest('.chart-card')
        : anchor;
    });
    return items;
  }

  function readPreferences() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {
        hidden: Array.isArray(value.hidden) ? value.hidden.filter(id => WIDGETS.some(w => w.id === id)) : [],
        order: Array.isArray(value.order) ? value.order.filter(id => WIDGETS.some(w => w.id === id)) : []
      };
    } catch (error) {
      return { hidden: [], order: [] };
    }
  }

  function completeOrder(order) {
    const result = order.slice();
    WIDGETS.forEach(function (widget) {
      if (!result.includes(widget.id)) result.push(widget.id);
    });
    return result;
  }

  function applyPreferences(preferences) {
    const items = resolveWidgets();
    const dashboard = getDashboard();
    if (!items || !dashboard) return;
    const order = completeOrder(preferences.order);
    order.forEach(function (id) {
      const element = items[id];
      if (!element) return;
      element.hidden = preferences.hidden.includes(id);
      dashboard.appendChild(element);
    });
  }

  function savePreferences(preferences) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
      return true;
    } catch (error) {
      const status = document.getElementById('dashboard-customizer-status');
      if (status) status.textContent = 'Could not save preferences in this browser.';
      return false;
    }
  }

  function moveWidget(preferences, id, direction) {
    const order = completeOrder(preferences.order);
    const index = order.indexOf(id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= order.length) return;
    const swap = order[index];
    order[index] = order[target];
    order[target] = swap;
    preferences.order = order;
    savePreferences(preferences);
    applyPreferences(preferences);
    renderControls();
    announce('Dashboard layout updated.');
  }

  function announce(message) {
    const status = document.getElementById('dashboard-customizer-status');
    if (status) status.textContent = message;
  }

  function renderControls() {
    const host = document.getElementById('dashboard-customizer-controls');
    if (!host) return;
    const preferences = readPreferences();
    const order = completeOrder(preferences.order);
    host.replaceChildren();

    order.forEach(function (id, index) {
      const widget = WIDGETS.find(item => item.id === id);
      if (!widget) return;
      const row = document.createElement('div');
      row.className = 'pfre-dashboard-widget-row';

      const label = document.createElement('label');
      label.className = 'pfre-dashboard-widget-label';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = !preferences.hidden.includes(id);
      checkbox.addEventListener('change', function () {
        const next = readPreferences();
        next.hidden = checkbox.checked
          ? next.hidden.filter(value => value !== id)
          : Array.from(new Set(next.hidden.concat(id)));
        savePreferences(next);
        applyPreferences(next);
        announce(widget.label + (checkbox.checked ? ' shown.' : ' hidden.') + ' Saved on this browser.');
      });
      const name = document.createElement('span');
      name.textContent = widget.label;
      label.append(checkbox, name);

      const actions = document.createElement('div');
      actions.className = 'pfre-dashboard-widget-actions';
      [-1, 1].forEach(function (direction) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'topbar-btn';
        button.textContent = direction < 0 ? '↑' : '↓';
        button.setAttribute('aria-label', (direction < 0 ? 'Move up ' : 'Move down ') + widget.label);
        button.disabled = direction < 0 ? index === 0 : index === order.length - 1;
        button.addEventListener('click', function () {
          moveWidget(readPreferences(), id, direction);
        });
        actions.appendChild(button);
      });
      row.append(label, actions);
      host.appendChild(row);
    });
  }

  function addStyles() {
    const style = document.createElement('style');
    style.textContent = [
      '#dashboard-customizer{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:16px;margin:0 0 20px}',
      '#dashboard-customizer summary{cursor:pointer;font-weight:700;color:var(--text);font-size:13px}',
      '#dashboard-customizer .pfre-dashboard-help{color:var(--text-2);font-size:12px;margin:8px 0 12px}',
      '#dashboard-customizer-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 18px}',
      '.pfre-dashboard-widget-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;padding:7px 0;border-bottom:1px solid var(--border)}',
      '.pfre-dashboard-widget-label{display:flex;align-items:center;gap:8px;min-width:0;color:var(--text-2);font-size:12px}',
      '.pfre-dashboard-widget-label input{accent-color:var(--blue);flex-shrink:0}',
      '.pfre-dashboard-widget-actions{display:flex;gap:5px;flex-shrink:0}',
      '.pfre-dashboard-widget-actions .topbar-btn{padding:3px 9px;min-width:32px}',
      '.pfre-dashboard-widget-actions .topbar-btn:disabled{opacity:.35;cursor:not-allowed}',
      '#dashboard-customizer-status{min-height:18px;color:var(--text-2);font-size:11px;margin-top:10px}',
      '#view-dashboard [hidden]{display:none!important}',
      '@media(max-width:640px){#dashboard-customizer-controls{grid-template-columns:1fr}}'
    ].join('');
    document.head.appendChild(style);
  }

  function init() {
    const dashboard = getDashboard();
    if (!dashboard || document.getElementById('dashboard-customizer')) return;
    const items = resolveWidgets();
    if (!items || Object.keys(items).length !== WIDGETS.length) return;

    addStyles();
    const panel = document.createElement('details');
    panel.id = 'dashboard-customizer';
    const summary = document.createElement('summary');
    summary.textContent = '⚙ Customize dashboard';
    const help = document.createElement('p');
    help.className = 'pfre-dashboard-help';
    help.textContent = 'Show or hide dashboard sections and change their order. Your choices are saved only in this browser.';
    const controls = document.createElement('div');
    controls.id = 'dashboard-customizer-controls';
    const status = document.createElement('p');
    status.id = 'dashboard-customizer-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const footer = document.createElement('div');
    footer.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:12px';
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'topbar-btn';
    reset.textContent = 'Reset to default';
    reset.addEventListener('click', function () {
      const defaults = { hidden: [], order: WIDGETS.map(widget => widget.id) };
      savePreferences(defaults);
      applyPreferences(defaults);
      renderControls();
      announce('Dashboard restored to its default layout.');
    });
    footer.appendChild(reset);
    panel.append(summary, help, controls, status, footer);
    dashboard.insertBefore(panel, dashboard.firstChild);

    const preferences = readPreferences();
    preferences.order = completeOrder(preferences.order);
    applyPreferences(preferences);
    renderControls();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
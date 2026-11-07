(function () {
  'use strict';

  const MODULES = {
    'admin.html': { group: 'Workspace', label: 'Dashboard' },
    'crm.html': { group: 'Workspace', label: 'CRM' },
    'contacts.html': { group: 'Workspace', label: 'Contacts' },
    'schedule.html': { group: 'Workspace', label: 'Schedule' },
    'reminders.html': { group: 'Workspace', label: 'Reminders' },
    'inventory.html': { group: 'REMS', label: 'Property Inventory' },
    'price-trends.html': { group: 'REMS', label: 'Price Trends' },
    'agreement-registration.html': { group: 'REMS', label: 'Agreement & Registration' },
    'finance.html': { group: 'ERP', label: 'Finance' },
    'hrms.html': { group: 'ERP', label: 'HRMS' },
    'analytics.html': { group: 'Workspace', label: 'Analytics' },
    'email-templates.html': { group: 'Workspace', label: 'Email Templates' },
    'cms.html': { group: 'Website', label: 'Content Management' },
    'team-directory.html': { group: 'Workspace', label: 'Team Directory' }
  };

  function initBreadcrumbs() {
    if (document.getElementById('pfreBreadcrumbs')) return;
    const page = (window.location.pathname.split('/').pop() || 'admin.html').toLowerCase();
    const current = MODULES[page];
    if (!current) return;
    const main = document.querySelector('main.admin-content, main#crmMain, main#financeMain, main');
    if (!main) return;

    const style = document.createElement('style');
    style.textContent = [
      '#pfreBreadcrumbs{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:0 0 18px;padding:0 0 12px;border-bottom:1px solid var(--border,#e2e8f0);font-size:12px;color:var(--muted,#64748b)}',
      '#pfreBreadcrumbs a{color:var(--primary,#1155CC);text-decoration:none;font-weight:600}',
      '#pfreBreadcrumbs a:hover{text-decoration:underline}',
      '#pfreBreadcrumbs [aria-current=page]{color:var(--text,#0f172a);font-weight:700}',
      '#pfreBreadcrumbs .pfre-crumb-separator{opacity:.55}',
      '@media print{#pfreBreadcrumbs{display:none}}'
    ].join('');
    document.head.appendChild(style);

    const nav = document.createElement('nav');
    nav.id = 'pfreBreadcrumbs';
    nav.setAttribute('aria-label', 'Breadcrumb');
    const root = document.createElement('a');
    root.href = '/admin.html';
    root.textContent = 'Workspace';
    nav.appendChild(root);

    const separator = document.createElement('span');
    separator.className = 'pfre-crumb-separator';
    separator.setAttribute('aria-hidden', 'true');
    separator.textContent = '/';
    nav.appendChild(separator);

    if (current.group !== 'Workspace' && current.group !== 'Website') {
      const group = document.createElement('span');
      group.textContent = current.group;
      nav.appendChild(group);
      const second = separator.cloneNode(true);
      nav.appendChild(second);
    } else if (current.group === 'Website') {
      const group = document.createElement('span');
      group.textContent = 'Website';
      nav.appendChild(group);
      nav.appendChild(separator.cloneNode(true));
    }

    const label = document.createElement('span');
    label.textContent = current.label;
    label.setAttribute('aria-current', 'page');
    nav.appendChild(label);
    main.insertBefore(nav, main.firstChild);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBreadcrumbs, { once: true });
  } else {
    initBreadcrumbs();
  }
})();
/**
 * PFRE Global Command Palette
 * Ctrl+K opens navigation/search; Shift+/ opens shortcut help.
 * Voice navigation is optional and uses the browser Web Speech API.
 */
(function (window, document) {
  'use strict';
  if (window.pfreCommandPaletteReady) return;
  window.pfreCommandPaletteReady = true;

  const STORAGE_KEY = 'pfre_recent_modules';
  const modules = [
    { name: 'REMS Inventory', group: 'REMS', url: '/inventory.html', terms: 'property inventory assets listings' },
    { name: 'Projects & Builder Inventory', group: 'REMS', url: '/projects.html', terms: 'builder projects rera' },
    { name: 'CRM Leads Pipeline', group: 'CRM', url: '/crm.html', terms: 'leads customers contacts pipeline kanban' },
    { name: 'Contacts', group: 'CRM', url: '/contacts.html', terms: 'people phone email' },
    { name: 'Schedule & Visits', group: 'CRM', url: '/schedule.html', terms: 'calendar site visit appointments' },
    { name: 'Brokerage Finance', group: 'ERP Finance', url: '/finance.html', terms: 'invoice expense ledger accounting' , role: 'super_admin'},
    { name: 'Analytics Dashboard', group: 'Analytics', url: '/analytics.html', terms: 'reports conversion leaderboard' },
    { name: 'Team HRMS', group: 'HRMS', url: '/hrms.html', terms: 'employees payroll team' , role: 'admin'},
    { name: 'Team Directory', group: 'HRMS', url: '/team-directory.html', terms: 'staff employees directory' , role: 'admin'},
    { name: 'Admin Portal', group: 'Administration', url: '/admin.html', terms: 'settings users permissions' },
    { name: 'CMS & Website Content', group: 'Administration', url: '/cms.html', terms: 'website content pages' }
  ];

  const styles = `
    #pfre-command-overlay{position:fixed;inset:0;z-index:100500;background:rgba(5,12,25,.68);display:none;align-items:flex-start;justify-content:center;padding:12vh 16px 24px}
    #pfre-command-overlay.open{display:flex}
    #pfre-command-dialog{width:min(680px,100%);max-height:76vh;background:var(--card,#fff);color:var(--text,#172033);border:1px solid var(--border,#d9e0ea);border-radius:16px;box-shadow:0 24px 80px rgba(0,0,0,.35);overflow:hidden}
    #pfre-command-input{width:100%;padding:18px 20px;border:0;border-bottom:1px solid var(--border,#d9e0ea);background:transparent;color:inherit;font:inherit;font-size:16px;outline:none}
    #pfre-command-results{padding:8px;overflow:auto;max-height:54vh}
    .pfre-command-group{padding:10px 12px 5px;color:var(--muted,#64748b);font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
    .pfre-command-item{display:flex;width:100%;gap:12px;align-items:center;text-align:left;padding:11px 12px;border:0;border-radius:9px;background:transparent;color:inherit;cursor:pointer}
    .pfre-command-item:hover,.pfre-command-item:focus{background:var(--surface,#eef3fa);outline:none}
    .pfre-command-item small{margin-left:auto;color:var(--muted,#64748b)}
    .pfre-command-empty{padding:22px;color:var(--muted,#64748b);text-align:center}
    #pfre-shortcut-help{position:fixed;inset:0;z-index:100501;background:rgba(5,12,25,.68);display:none;align-items:center;justify-content:center;padding:16px}
    #pfre-shortcut-help.open{display:flex}
    #pfre-shortcut-card{width:min(520px,100%);background:var(--card,#fff);color:var(--text,#172033);border-radius:16px;padding:22px;box-shadow:0 24px 80px rgba(0,0,0,.35)}
    .pfre-shortcut-row{display:flex;justify-content:space-between;gap:16px;padding:9px 0;border-bottom:1px solid var(--border,#d9e0ea)}
    .pfre-shortcut-row kbd{background:var(--surface,#eef3fa);padding:3px 8px;border-radius:6px;font:600 12px monospace}
  `;
  const style = document.createElement('style');
  style.textContent = styles;
  document.head.appendChild(style);

  const overlay = document.createElement('div');
  overlay.id = 'pfre-command-overlay';
  overlay.innerHTML = '<section id="pfre-command-dialog" role="dialog" aria-modal="true" aria-label="Command palette"><input id="pfre-command-input" type="search" autocomplete="off" placeholder="Search modules and actions… (Esc to close)"><div id="pfre-command-results"></div><div style="padding:9px 16px;border-top:1px solid var(--border,#d9e0ea);font-size:11px;color:var(--muted,#64748b)">↑ ↓ to navigate · Enter to open · Ctrl+K to toggle · Shift+/ for shortcuts</div></section>';
  document.body.appendChild(overlay);

  const help = document.createElement('div');
  help.id = 'pfre-shortcut-help';
  help.innerHTML = '<section id="pfre-shortcut-card" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><h2 style="margin:0;font-size:18px">Keyboard shortcuts</h2><button type="button" id="pfre-shortcut-close" aria-label="Close shortcuts">✕</button></div><div class="pfre-shortcut-row"><span>Open command palette</span><kbd>Ctrl + K</kbd></div><div class="pfre-shortcut-row"><span>Show shortcut help</span><kbd>Shift + /</kbd></div><div class="pfre-shortcut-row"><span>Close dialog</span><kbd>Esc</kbd></div><div class="pfre-shortcut-row"><span>Move through results</span><kbd>↑ / ↓</kbd></div><div class="pfre-shortcut-row"><span>Open selected result</span><kbd>Enter</kbd></div><div class="pfre-shortcut-row"><span>Voice module navigation</span><kbd>Say “Open CRM”</kbd></div></section>';
  document.body.appendChild(help);

  const input = document.getElementById('pfre-command-input');
  const results = document.getElementById('pfre-command-results');
  let selected = 0;
  let visible = [];

  function roleAllowed(item) {
    if (!item.role) return true;
    const role = String(window.PFRE_AUTH?.role || window.pfreAuth?.role || document.body?.dataset?.userRole || '').toLowerCase();
    if (!role) return true; // Existing page-level auth guard remains authoritative.
    const rank = { viewer: 0, agent: 1, staff: 1, manager: 2, admin: 3, super_admin: 4, owner: 4 };
    return (rank[role] || 0) >= (rank[item.role] || 0);
  }

  function getRecent() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]').filter(x => typeof x === 'string'); }
    catch (_) { return []; }
  }
  function recordVisit(item) {
    try {
      const recent = [item.url, ...getRecent().filter(url => url !== item.url)].slice(0, 5);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(recent));
    } catch (_) {}
  }
  function render(query) {
    const q = query.trim().toLowerCase();
    visible = modules.filter(item => roleAllowed(item) && (!q || (item.name + ' ' + item.group + ' ' + item.terms).toLowerCase().includes(q)));
    selected = Math.min(selected, Math.max(0, visible.length - 1));
    if (!q) {
      const recent = getRecent();
      visible.sort((a,b) => {
        const ai = recent.indexOf(a.url), bi = recent.indexOf(b.url);
        return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
      });
    }
    let html = '';
    let lastGroup = '';
    visible.forEach((item, index) => {
      if (item.group !== lastGroup) {
        html += '<div class="pfre-command-group">' + item.group + '</div>';
        lastGroup = item.group;
      }
      html += '<button type="button" class="pfre-command-item" data-index="' + index + '" aria-selected="' + (index === selected) + '"><span>↗</span><span>' + item.name + '</span><small>' + item.url + '</small></button>';
    });
    results.innerHTML = html || '<div class="pfre-command-empty">No matching modules. Try CRM, REMS, Finance, HRMS or Contacts.</div>';
    results.querySelectorAll('[data-index]').forEach(button => {
      button.addEventListener('mouseenter', () => { selected = Number(button.dataset.index); paintSelection(); });
      button.addEventListener('click', () => openSelected(Number(button.dataset.index)));
    });
  }
  function paintSelection() {
    results.querySelectorAll('[data-index]').forEach(button => {
      const active = Number(button.dataset.index) === selected;
      button.setAttribute('aria-selected', String(active));
      button.style.background = active ? 'var(--surface,#eef3fa)' : 'transparent';
    });
  }
  function openSelected(index = selected) {
    const item = visible[index];
    if (!item) return;
    recordVisit(item);
    window.location.href = item.url;
  }
  function openPalette() {
    overlay.classList.add('open');
    help.classList.remove('open');
    input.value = '';
    render('');
    setTimeout(() => input.focus(), 0);
  }
  function closeAll() {
    overlay.classList.remove('open');
    help.classList.remove('open');
  }
  function openHelp() {
    closeAll();
    help.classList.add('open');
    document.getElementById('pfre-shortcut-close').focus();
  }
  input.addEventListener('input', () => { selected = 0; render(input.value); });
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); selected = Math.min(selected + 1, visible.length - 1); paintSelection(); }
    if (event.key === 'ArrowUp') { event.preventDefault(); selected = Math.max(selected - 1, 0); paintSelection(); }
    if (event.key === 'Enter') { event.preventDefault(); openSelected(); }
  });
  overlay.addEventListener('click', event => { if (event.target === overlay) closeAll(); });
  help.addEventListener('click', event => { if (event.target === help) closeAll(); });
  document.getElementById('pfre-shortcut-close').addEventListener('click', closeAll);

  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      overlay.classList.contains('open') ? closeAll() : openPalette();
    }
    if (event.shiftKey && (event.key === '?' || (event.key === '/' && event.shiftKey))) {
      event.preventDefault();
      openHelp();
    }
    if (event.key === 'Escape') closeAll();
  });

  // Optional voice navigation. No recording is retained; speech is interpreted by the browser.
  window.pfreVoiceNavigate = function () {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      window.alert('Voice navigation is not supported in this browser. Use Ctrl+K instead.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = event => {
      const spoken = event.results?.[0]?.[0]?.transcript || '';
      const query = spoken.toLowerCase().replace(/^(please\s+)?(go to|open|navigate to)\s+/, '').trim();
      if (!query) return;
      openPalette();
      input.value = query;
      render(query);
      if (visible.length === 1) openSelected(0);
    };
    recognition.onerror = () => window.alert('Voice recognition could not complete. Check microphone permission and try again.');
    recognition.start();
  };
})(window, document);

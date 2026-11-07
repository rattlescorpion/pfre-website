/**
 * PFRE CRM Quick Add
 * Minimal lead capture that submits through the existing CRM lead form.
 * Existing pipeline persistence and rendering remain the single source of truth.
 */
(function (window, document) {
  'use strict';
  document.addEventListener('DOMContentLoaded', function () {
    if (!document.body.classList.contains('admin-body') || !document.getElementById('leadEntryForm')) return;
    if (document.getElementById('pfreQuickAddModal')) return;

    const style = document.createElement('style');
    style.textContent = `
      #pfreQuickAddFab{position:fixed;right:24px;bottom:26px;z-index:10020;border:0;border-radius:999px;background:#1155CC;color:#fff;padding:14px 20px;font-weight:800;box-shadow:0 8px 26px rgba(17,85,204,.32);cursor:pointer}
      #pfreQuickAddModal{position:fixed;inset:0;z-index:10021;background:rgba(5,12,25,.66);display:none;align-items:center;justify-content:center;padding:16px}
      #pfreQuickAddModal.open{display:flex}
      #pfreQuickAddCard{width:min(420px,100%);background:var(--card,#fff);color:var(--text,#172033);border:1px solid var(--border,#d9e0ea);border-radius:16px;padding:22px;box-shadow:0 24px 70px rgba(0,0,0,.3)}
      #pfreQuickAddCard label{display:block;font-size:12px;font-weight:700;margin:12px 0 5px}
      #pfreQuickAddCard input,#pfreQuickAddCard select{width:100%;min-height:42px;padding:9px 11px;border:1px solid var(--border,#cbd5e1);border-radius:8px;background:var(--surface,#fff);color:inherit}
      @media(max-width:600px){#pfreQuickAddFab{right:14px;bottom:16px;padding:12px 16px}}
    `;
    document.head.appendChild(style);

    const modal = document.createElement('div');
    modal.id = 'pfreQuickAddModal';
    modal.innerHTML = `
      <section id="pfreQuickAddCard" role="dialog" aria-modal="true" aria-labelledby="pfreQuickAddTitle">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
          <h2 id="pfreQuickAddTitle" style="margin:0;font-size:18px">Quick Add Lead</h2>
          <button type="button" id="pfreQuickAddClose" aria-label="Close" style="border:0;background:transparent;color:inherit;font-size:24px;cursor:pointer">×</button>
        </div>
        <form id="pfreQuickAddForm">
          <label for="pfreQuickName">Name *</label>
          <input id="pfreQuickName" maxlength="255" required autocomplete="name" placeholder="Client full name">
          <label for="pfreQuickPhone">Phone *</label>
          <input id="pfreQuickPhone" type="tel" maxlength="25" required autocomplete="tel" placeholder="+91 98XXXXXXXX">
          <label for="pfreQuickSource">Lead source</label>
          <select id="pfreQuickSource">
            <option value="website_form">Website</option>
            <option value="whatsapp_direct">WhatsApp</option>
            <option value="phone_call">Phone call</option>
            <option value="walk_in">Walk-in</option>
            <option value="referral">Referral</option>
            <option value="other">Other</option>
          </select>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:18px">
            <button type="button" id="pfreQuickAddCancel" class="btn btn-outline btn-sm">Cancel</button>
            <button type="submit" class="btn btn-primary btn-sm">Save lead</button>
          </div>
          <p style="font-size:11px;color:var(--muted,#64748b);margin:12px 0 0">New lead is added to the existing CRM pipeline as a new inquiry.</p>
        </form>
      </section>`;
    document.body.appendChild(modal);

    const fab = document.createElement('button');
    fab.type = 'button';
    fab.id = 'pfreQuickAddFab';
    fab.textContent = '+ Quick Add';
    fab.setAttribute('aria-haspopup', 'dialog');
    document.body.appendChild(fab);

    const close = () => { modal.classList.remove('open'); fab.focus(); };
    const open = () => { modal.classList.add('open'); document.getElementById('pfreQuickName').focus(); };
    fab.addEventListener('click', open);
    document.getElementById('pfreQuickAddClose').addEventListener('click', close);
    document.getElementById('pfreQuickAddCancel').addEventListener('click', close);
    modal.addEventListener('click', event => { if (event.target === modal) close(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && modal.classList.contains('open')) close(); });

    document.getElementById('pfreQuickAddForm').addEventListener('submit', event => {
      event.preventDefault();
      const name = document.getElementById('pfreQuickName').value.trim();
      const phone = document.getElementById('pfreQuickPhone').value.trim();
      const source = document.getElementById('pfreQuickSource').value;
      if (!name || !phone) return;

      // Populate and submit the established form so existing validation,
      // local pipeline persistence, counters and table rendering are reused.
      document.getElementById('nlName').value = name;
      document.getElementById('nlPhone').value = phone;
      document.getElementById('nlEmail').value = '';
      document.getElementById('nlIntent').value = 'buy';
      document.getElementById('nlLocality').value = 'Other Suburbs';
      document.getElementById('nlBudget').value = '';
      document.getElementById('nlStage').value = 'new';
      document.getElementById('nlSource').value = source;
      document.getElementById('nlNotes').value = '';
      document.getElementById('leadEntryForm').requestSubmit();
      event.target.reset();
      close();
    });
  });
})(window, document);

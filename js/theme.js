/**
 * js/theme.js
 * Property Finder Real Estate - Mumbai
 * Theme Management Engine & System Preference Synchronization
 */

(function (window, document) {
  'use strict';

  // Keep CRM theme preferences separate from the public website.
  // CRM pages default to light mode; users can still opt into dark mode.
  const IS_CRM_PAGE = !!(document.body && document.body.classList.contains('admin-body'));
  const STORAGE_KEY = IS_CRM_PAGE ? 'pfre_crm_theme' : 'pfre_theme';
  const THEME_DARK = 'dark';
  const THEME_LIGHT = 'light';

  function getSystemPreference() {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return THEME_DARK;
    }
    return THEME_LIGHT;
  }

  function getStoredTheme() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return null;
    }
  }

  function resolveEffectiveTheme() {
    const stored = getStoredTheme();
    if (stored === THEME_DARK || stored === THEME_LIGHT) {
      return stored;
    }
    return IS_CRM_PAGE ? THEME_LIGHT : getSystemPreference();
  }

  function updateMetaThemeColor(theme) {
    const metaTag = document.querySelector('meta[name="theme-color"]');
    if (!metaTag) return;
    metaTag.setAttribute('content', theme === THEME_DARK ? '#070C14' : '#FFFFFF');
  }

  function updateToggleButtons(theme) {
    const buttons = document.querySelectorAll('.theme-toggle, #themeToggle, .theme-toggle-btn, [data-pfre-theme-toggle]');
    buttons.forEach(btn => {
      const nextLabel = theme === THEME_DARK ? 'Switch to light mode' : 'Switch to dark mode';
      btn.setAttribute('aria-label', nextLabel);
      btn.setAttribute('title', nextLabel);
      btn.setAttribute('aria-pressed', String(theme === THEME_DARK));
      btn.setAttribute('data-current-theme', theme);
      if (btn.hasAttribute('data-pfre-theme-icon')) {
        btn.innerHTML = theme === THEME_DARK
          ? '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.5 15.5A8.5 8.5 0 0 1 8.5 3.5 8.5 8.5 0 1 0 20.5 15.5Z"/></svg>';
      }
    });
  }

  function applyTheme(theme, persist = true) {
    const targetTheme = theme === THEME_DARK ? THEME_DARK : THEME_LIGHT;
    const root = document.documentElement;

    root.setAttribute('data-theme', targetTheme);
    root.classList.remove('theme-light', 'theme-dark');
    root.classList.add(`theme-${targetTheme}`);

    updateMetaThemeColor(targetTheme);
    updateToggleButtons(targetTheme);

    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, targetTheme);
      } catch (e) {
        console.warn('LocalStorage unavailable for theme persistence:', e.message);
      }
    }

    const event = new CustomEvent('pfre:theme-changed', {
      detail: { theme: targetTheme }
    });
    window.dispatchEvent(event);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || resolveEffectiveTheme();
    const nextTheme = current === THEME_DARK ? THEME_LIGHT : THEME_DARK;
    applyTheme(nextTheme, true);
    return nextTheme;
  }

  function listenToSystemChanges() {
    // CRM uses an intentional light default rather than inheriting the OS theme.
    if (IS_CRM_PAGE || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const handler = (e) => {
      const stored = getStoredTheme();
      if (!stored) {
        applyTheme(e.matches ? THEME_DARK : THEME_LIGHT, false);
      }
    };

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handler);
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(handler);
    }
  }

  // Use delegated click handling so both static and dynamically injected
  // theme buttons work, including the shared header created by layout.js.
  function bindToggles() {
    if (document.documentElement.hasAttribute('data-pfre-theme-click-bound')) return;
    document.documentElement.setAttribute('data-pfre-theme-click-bound', 'true');

    document.addEventListener('click', function (e) {
      const button = e.target && e.target.closest
        ? e.target.closest('.theme-toggle, #themeToggle, .theme-toggle-btn, [data-pfre-theme-toggle]')
        : null;
      if (!button) return;
      e.preventDefault();
      toggleTheme();
    });
  }

  // Site-wide abbreviation glossary: recognised terms display their full form on hover/focus.
  // Native <abbr title> keeps this lightweight and accessible without a tooltip library.
  function initAbbreviationGlossary() {
    if (document.documentElement.hasAttribute('data-pfre-glossary-ready')) return;
    document.documentElement.setAttribute('data-pfre-glossary-ready', 'true');

    const glossary = {
      CRM: 'Customer Relationship Management',
      HRMS: 'Human Resource Management System',
      UI: 'User Interface',
      UX: 'User Experience',
      API: 'Application Programming Interface',
      RBAC: 'Role-Based Access Control',
      KPI: 'Key Performance Indicator',
      SLA: 'Service-Level Agreement',
      GST: 'Goods and Services Tax',
      PAN: 'Permanent Account Number',
      MahaRERA: 'Maharashtra Real Estate Regulatory Authority',
      SQL: 'Structured Query Language',
      AI: 'Artificial Intelligence',
      OTP: 'One-Time Password',
      KYC: 'Know Your Customer',
      TDS: 'Tax Deducted at Source',
      EMI: 'Equated Monthly Instalment',
      PWA: 'Progressive Web App',
      SEO: 'Search Engine Optimisation',
      URL: 'Uniform Resource Locator',
      HTML: 'HyperText Markup Language',
      CSS: 'Cascading Style Sheets',
      JS: 'JavaScript',
      PDF: 'Portable Document Format',
      SaaS: 'Software as a Service',
      CRUD: 'Create, Read, Update and Delete',
      CSV: 'Comma-Separated Values',
      JSON: 'JavaScript Object Notation',
      DB: 'Database',
      PFRE: 'Property Finder Real Estate',
      BHK: 'Bedroom, Hall and Kitchen',
      FSI: 'Floor Space Index',
      OC: 'Occupancy Certificate',
      CC: 'Commencement Certificate',
      NOC: 'No Objection Certificate',
      LOI: 'Letter of Intent',
      MOU: 'Memorandum of Understanding',
      POA: 'Power of Attorney',
      HNI: 'High-Net-Worth Individual',
      NRI: 'Non-Resident Indian',
      EMD: 'Earnest Money Deposit',
      CAM: 'Common Area Maintenance',
      IFMS: 'Interest-Free Maintenance Security',
      LRD: 'Lease Rental Discounting',
      RERA: 'Real Estate (Regulation and Development) Act, 2016',
      IGR: 'Inspector General of Registration',
      ASR: 'Annual Statement of Rates',
      ATS: 'Agreement to Sell',
      AFS: 'Agreement for Sale',
      LLA: 'Leave and Licence Agreement',
      EC: 'Encumbrance Certificate',
      CTS: 'City Survey Number',
      CRZ: 'Coastal Regulation Zone',
      UDS: 'Undivided Share of Land',
      RWA: 'Residents Welfare Association',
      CHS: 'Co-operative Housing Society',
      AGM: 'Annual General Meeting',
      SGM: 'Special General Meeting',
      MOFA: 'Maharashtra Ownership Flats Act, 1963',
      MCS: 'Maharashtra Co-operative Societies Act, 1960',
      IOD: 'Intimation of Disapproval',
      BMC: 'Brihanmumbai Municipal Corporation',
      MCGM: 'Municipal Corporation of Greater Mumbai',
      MHADA: 'Maharashtra Housing and Area Development Authority',
      SRA: 'Slum Rehabilitation Authority',
      CIDCO: 'City and Industrial Development Corporation',
      MMRDA: 'Mumbai Metropolitan Region Development Authority',
      GSTIN: 'Goods and Services Tax Identification Number',
      TAN: 'Tax Deduction and Collection Account Number',
      HSN: 'Harmonised System of Nomenclature',
      LLP: 'Limited Liability Partnership',
      CIN: 'Corporate Identification Number',
      MSME: 'Micro, Small and Medium Enterprises',
      IFSC: 'Indian Financial System Code',
      NEFT: 'National Electronic Funds Transfer',
      RTGS: 'Real Time Gross Settlement',
      IMPS: 'Immediate Payment Service',
      UPI: 'Unified Payments Interface',
      ROI: 'Return on Investment',
      IRR: 'Internal Rate of Return',
      LTV: 'Loan-to-Value Ratio',
      FOIR: 'Fixed Obligation to Income Ratio',
      CIBIL: 'Credit Information Bureau (India) Limited',
      NPV: 'Net Present Value',
      TAT: 'Turnaround Time',
      SOP: 'Standard Operating Procedure',
      MIS: 'Management Information System'
    };

    // Public read-only glossary data for the dedicated glossary page.
    window.PFRE_GLOSSARY = Object.freeze({ ...glossary });

    const terms = Object.keys(glossary).sort((a, b) => b.length - a.length);
    const matcher = new RegExp('\\b(' + terms.join('|') + ')\\b', 'gi');
    const excluded = 'SCRIPT,STYLE,NOSCRIPT,TEXTAREA,INPUT,SELECT,OPTION,CODE,PRE,KBD,SAMP,ABBR';

    function shouldSkip(textNode) {
      const parent = textNode.parentElement;
      if (!parent || !parent.isConnected) return true;
      if (parent.closest('[data-preserve-case],a[href^="mailto:"],a[href^="tel:"]')) return true;
      return parent.closest(excluded.split(',').map(tag => tag.toLowerCase()).join(','));
    }

    function decorateTextNode(textNode) {
      if (!textNode || textNode.nodeType !== Node.TEXT_NODE || shouldSkip(textNode)) return;
      const value = textNode.nodeValue;
      if (!value || !matcher.test(value)) {
        matcher.lastIndex = 0;
        return;
      }
      matcher.lastIndex = 0;

      const fragment = document.createDocumentFragment();
      let lastIndex = 0;
      let match;
      while ((match = matcher.exec(value)) !== null) {
        if (match.index > lastIndex) {
          fragment.appendChild(document.createTextNode(value.slice(lastIndex, match.index)));
        }
        const abbr = document.createElement('abbr');
        const matchedTerm = match[0];
        const glossaryKey = terms.find(term => term.toLowerCase() === matchedTerm.toLowerCase());
        abbr.title = glossary[glossaryKey];
        abbr.setAttribute('tabindex', '0');
        abbr.textContent = matchedTerm;
        abbr.className = 'pfre-glossary-term';
        fragment.appendChild(abbr);
        lastIndex = matcher.lastIndex;
      }
      if (lastIndex < value.length) {
        fragment.appendChild(document.createTextNode(value.slice(lastIndex)));
      }
      textNode.parentNode.replaceChild(fragment, textNode);
    }

    function scan(root) {
      if (!root) return;
      if (root.nodeType === Node.TEXT_NODE) {
        decorateTextNode(root);
        return;
      }
      if (root.nodeType !== Node.ELEMENT_NODE && root !== document) return;
      if (root.nodeType === Node.ELEMENT_NODE && root.matches('script,style,noscript,textarea,input,select,option,code,pre,kbd,samp,abbr,[data-preserve-case]')) return;

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(decorateTextNode);
    }

    const style = document.createElement('style');
    style.id = 'pfre-glossary-styles';
    style.textContent = '.pfre-glossary-term{cursor:help;text-decoration:underline dotted;text-decoration-color:#64748b;text-underline-offset:3px;text-decoration-thickness:1px} .pfre-glossary-term:focus{outline:2px solid #2563eb;outline-offset:2px;border-radius:2px} .pfre-glossary-tooltip{position:fixed;z-index:2147483000;max-width:min(320px,calc(100vw - 32px));padding:10px 12px;border-radius:8px;background:#111827;color:#fff;font:500 14px/1.45 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.22);pointer-events:none} .pfre-glossary-tooltip[hidden]{display:none}';
    document.head.appendChild(style);

    const tooltip = document.createElement('div');
    tooltip.id = 'pfre-glossary-tooltip';
    tooltip.className = 'pfre-glossary-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    tooltip.hidden = true;
    document.body.appendChild(tooltip);

    let activeAbbreviation = null;

    function hideGlossaryTooltip() {
      if (activeAbbreviation) activeAbbreviation.setAttribute('aria-expanded', 'false');
      activeAbbreviation = null;
      tooltip.hidden = true;
      tooltip.textContent = '';
    }

    function showGlossaryTooltip(abbreviation) {
      if (!abbreviation || !abbreviation.title) return;
      if (activeAbbreviation && activeAbbreviation !== abbreviation) {
        activeAbbreviation.setAttribute('aria-expanded', 'false');
      }
      activeAbbreviation = abbreviation;
      abbreviation.setAttribute('aria-expanded', 'true');
      abbreviation.setAttribute('aria-describedby', tooltip.id);
      tooltip.textContent = abbreviation.title;
      tooltip.hidden = false;

      const rect = abbreviation.getBoundingClientRect();
      const tipRect = tooltip.getBoundingClientRect();
      const margin = 16;
      const left = Math.max(margin, Math.min(
        rect.left + (rect.width / 2) - (tipRect.width / 2),
        window.innerWidth - tipRect.width - margin
      ));
      const top = rect.bottom + tipRect.height + 10 <= window.innerHeight
        ? rect.bottom + 8
        : Math.max(margin, rect.top - tipRect.height - 8);
      tooltip.style.left = left + 'px';
      tooltip.style.top = top + 'px';
    }

    document.addEventListener('click', event => {
      const abbreviation = event.target.closest && event.target.closest('.pfre-glossary-term');
      if (abbreviation) {
        if (activeAbbreviation === abbreviation && !tooltip.hidden) {
          hideGlossaryTooltip();
        } else {
          showGlossaryTooltip(abbreviation);
        }
        return;
      }
      if (!event.target.closest || !event.target.closest('#pfre-glossary-tooltip')) {
        hideGlossaryTooltip();
      }
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        hideGlossaryTooltip();
        return;
      }
      if ((event.key === 'Enter' || event.key === ' ') &&
          event.target && event.target.classList &&
          event.target.classList.contains('pfre-glossary-term')) {
        event.preventDefault();
        if (activeAbbreviation === event.target && !tooltip.hidden) {
          hideGlossaryTooltip();
        } else {
          showGlossaryTooltip(event.target);
        }
      }
    });

    window.addEventListener('resize', hideGlossaryTooltip, { passive: true });
    window.addEventListener('scroll', hideGlossaryTooltip, { passive: true, capture: true });

    scan(document.body);

    if ('MutationObserver' in window && document.body) {
      const observer = new MutationObserver(mutations => {
        mutations.forEach(mutation => {
          if (mutation.type === 'characterData') {
            decorateTextNode(mutation.target);
          } else {
            mutation.addedNodes.forEach(scan);
          }
        });
      });
      observer.observe(document.body, { childList: true, characterData: true, subtree: true });
    }
  }

  function init() {
    const initialTheme = resolveEffectiveTheme();
    applyTheme(initialTheme, false);
    initAbbreviationGlossary();
    listenToSystemChanges();
    bindToggles();
  }

  window.pfreTheme = {
    get: resolveEffectiveTheme,
    set: applyTheme,
    toggle: toggleTheme,
    init: init
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window, document);
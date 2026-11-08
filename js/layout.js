/**
 * js/layout.js
 * Property Finder Real Estate - Mumbai
 * Global Layout Engine & Dynamic Shell Injector
 */

(function (window, document) {
  'use strict';

  const configuredBrand = window.PFRE_CONFIG?.BRAND || {};
  const configuredAddress = configuredBrand.officeAddress || {};
  const addressParts = [
    configuredAddress.line1,
    configuredAddress.line2,
    configuredAddress.line3,
    configuredAddress.line4,
    configuredAddress.city,
    configuredAddress.state,
    configuredAddress.pincode,
    configuredAddress.country
  ].filter(part => typeof part === 'string' && part.trim());

  const BRAND = {
    name: configuredBrand.name || 'Property Finder Real Estate',
    phone: configuredBrand.phone || '+919326990050',
    displayPhone: configuredBrand.displayPhone || '+919326990050',
    email: configuredBrand.email || 'propertyfinderre@gmail.com',
    address: addressParts.length
      ? addressParts.join(', ')
      : 'Shop No. 9, Ground Floor, Building No. 3, Deepanjali Co-operative Housing Society Ltd., Baf-Hira Nagar, Lower Kharodi, Off. Marve Road, Malad West, Mumbai, Maharashtra 400095, India'
  };

  function renderNavbar() {
    const navMount = document.querySelector('site-navbar, header#mainHeader, [data-mount="header"], .site-header');
    if (!navMount || navMount.children.length > 0) return;

    navMount.className = 'navbar';
    if (navMount.matches('site-navbar')) navMount.style.display = 'flex';
    navMount.innerHTML = `
      <a href="/" class="nav-logo" aria-label="${BRAND.name}">
        <img src="/images/logo.png" alt="${BRAND.name}" class="nav-logo-img" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
        <div class="nav-logo-fallback" style="display:none;flex-direction:column">
          <span style="font-weight:900;font-size:16px;color:var(--text);letter-spacing:-0.5px">PROPERTY FINDER</span>
          <span style="font-size:10px;font-weight:700;color:var(--blue);letter-spacing:1px">REAL ESTATE MUMBAI</span>
        </div>
      </a>

      <ul class="nav-menu">
        <li class="nav-item"><a href="/" class="nav-link" data-i18n="nav.home">Home</a></li>
        <li class="nav-item">
          <a href="/properties.html" class="nav-link" data-i18n="nav.properties">Properties &#9662;</a>
          <div class="dropdown">
            <a href="/properties.html?type=buy"><span class="dd-icon">&#127968;</span> Buy Residential</a>
            <a href="properties.html?type=rent"><span class="dd-icon">&#128273;</span> Rent Residential</a>
            <a href="properties.html?type=commercial"><span class="dd-icon">&#127970;</span> Commercial Spaces</a>
            <a href="/properties/flats-in-malad-west.html"><span class="dd-icon">&#128205;</span> Flats in Malad West</a>
            <a href="properties/flats-in-goregaon-east.html"><span class="dd-icon">&#128205;</span> Flats in Goregaon East</a>
            <a href="properties/flats-in-andheri-west.html"><span class="dd-icon">&#128205;</span> Flats in Andheri West</a>
          </div>
        </li>
        <li class="nav-item"><a href="/projects.html" class="nav-link" data-i18n="nav.projects">Projects</a></li>
        <li class="nav-item"><a href="/services.html" class="nav-link" data-i18n="nav.services">Services</a></li>
        <li class="nav-item">
          <a href="/calculators.html" class="nav-link" data-i18n="nav.calculators">Calculators &#9662;</a>
          <div class="dropdown">
            <a href="calculators.html"><span class="dd-icon">&#128425;</span> Home Loan EMI</a>
            <a href="/tds-calculators.html"><span class="dd-icon">&#128202;</span> Property TDS 1%</a>
            <a href="/converter.html"><span class="dd-icon">&#128208;</span> Area Converter</a>
            <a href="/agreement-registration.html"><span class="dd-icon">&#128221;</span> Stamp Duty Estimator</a>
          </div>
        </li>
        <li class="nav-item"><a href="/about.html" class="nav-link" data-i18n="nav.about">About</a></li>
        <li class="nav-item"><a href="/contact.html" class="nav-link" data-i18n="nav.contact">Contact</a></li>
      </ul>

      <div class="nav-actions">
        <button id="themeToggle" class="theme-toggle" aria-label="Toggle visual appearance">
          <span class="icon-light">&#9728;&#65039;</span>
          <span class="icon-dark">&#127769;</span>
        </button>
        <a href="tel:${BRAND.phone}" class="nav-phone">&#128222; ${BRAND.displayPhone}</a>
        <a href="/post-property.html" class="btn btn-primary btn-sm">Post Property</a>
        <button class="hamburger" type="button" aria-label="Open mobile menu" aria-expanded="false" aria-controls="pfreMobileMenu">
          <span></span>
          <span></span>
          <span></span>
        </button>
      </div>

      <nav class="mobile-menu" id="pfreMobileMenu" aria-label="Mobile navigation" aria-hidden="true">
        <div class="mob-section">Navigation</div>
        <a href="/">&#127968; Home</a>
        <a href="properties.html">&#127970; All Properties</a>
        <a href="projects.html">&#127959;&#65039; New Projects</a>
        <a href="services.html">&#128188; Agency Services</a>
        <a href="calculators.html">&#128425; EMI & Stamp Duty</a>
        <a href="agreement-registration.html">&#128221; Leave & License Registration</a>
        <a href="about.html">&#8505;&#65039; About Us</a>
        <a href="contact.html">&#128222; Contact Us</a>
        <a href="/glossary.html">&#128218; Real Estate Glossary</a>
        <div class="mob-section">Direct Contact</div>
        <a href="tel:${BRAND.phone}">&#128222; Call ${BRAND.displayPhone}</a>
        <a href="https://wa.me/${BRAND.phone.replace('+', '')}?text=Hello%20Property%20Finder%20Real%20Estate,%20I%20am%20looking%20for%20property%20assistance.">&#128172; WhatsApp Us</a>
        <a href="post-property.html" class="btn btn-primary mob-cta">Post Free Listing</a>
      </nav>
    `;
  }

  function renderFooter() {
    let footerMount = document.querySelector('site-footer');
    if (!footerMount) {
      const oldFooters = Array.from(document.querySelectorAll('footer'));
      footerMount = document.createElement('site-footer');
      if (oldFooters.length) {
        oldFooters[0].replaceWith(footerMount);
        oldFooters.slice(1).forEach(footer => footer.remove());
      } else {
        document.body.appendChild(footerMount);
      }
    }

    footerMount.className = 'footer';
    footerMount.style.display = 'block';
    footerMount.innerHTML = `
      <div class="footer-grid">
        <div class="footer-brand">
          <div class="footer-logo">
            <div class="footer-logo-text">
              <div class="brand">${BRAND.name}</div>
              <div class="sub">MAHARERA TRAINING COMPLETED; CERTIFICATE OBTAINED · AGENT REGISTRATION NOT YET OBTAINED</div>
            </div>
          </div>
          <p class="tagline">Your Trusted Real Estate Partner in Mumbai</p>
          <p>Assisting homebuyers, high-net-worth investors, and commercial tenants across Malad, Goregaon, Andheri, Borivali, and Kandivali with complete legal verification.</p>
          <div class="social-row">
            <a href="tel:${BRAND.phone}" class="social-btn" title="Phone Helpline">&#128222;</a>
            <a href="https://wa.me/${BRAND.phone.replace('+', '')}" target="_blank" rel="noopener" class="social-btn" title="WhatsApp Chat">&#128172;</a>
            <a href="mailto:${BRAND.email}" class="social-btn" title="Email Inquiries">&#9993;&#65039;</a>
          </div>
        </div>

        <div class="footer-col">
          <h4>Micro-Markets</h4>
          <a href="properties/flats-in-malad-west.html">Flats in Malad West</a>
          <a href="properties/flats-in-goregaon-east.html">Flats in Goregaon East</a>
          <a href="properties/flats-in-andheri-west.html">Flats in Andheri West</a>
          <a href="properties/flats-in-kandivali-west.html">Flats in Kandivali West</a>
          <a href="properties/flats-in-borivali-west.html">Flats in Borivali West</a>
          <a href="properties/commercial-office-andheri.html">Offices in Andheri</a>
        </div>

        <div class="footer-col">
          <h4>Tools & Resources</h4>
          <a href="calculators.html">Home Loan EMI Calculator</a>
          <a href="tds-calculators.html">Property TDS 1% Calculator</a>
          <a href="converter.html">Carpet Area Converter</a>
          <a href="agreement-registration.html">Leave & License Registration</a>
          <a href="/price-trends.html">Mumbai Price Trends</a>
          <a href="/nri.html">NRI Real Estate Services</a>
          <a href="/glossary.html">Real Estate Glossary</a>
        </div>

        <div class="footer-col">
          <h4>Head Office</h4>
          <div class="footer-contact-row">
            <span>&#128205;</span>
            <span>${BRAND.address}</span>
          </div>
          <div class="footer-contact-row">
            <span>&#128222;</span>
            <span><a href="tel:${BRAND.phone}">${BRAND.displayPhone}</a></span>
          </div>
          <div class="footer-contact-row">
            <span>&#9993;&#65039;</span>
            <span><a href="mailto:${BRAND.email}">${BRAND.email}</a></span>
          </div>
          <div class="footer-contact-row">
            <span>&#128337;</span>
            <span>Monday – Saturday: 10:00 AM – 8:00 PM</span>
          </div>
        </div>
      </div>

      <div class="footer-bottom">
        <div>&copy; 2018–2026 ${BRAND.name}. All rights reserved. MahaRERA training completed; training certificate obtained; agent registration not yet obtained</div>
        <div style="display:flex;gap:16px;flex-wrap:wrap">
          <a href="/privacy-policy.html">Privacy Policy</a>
          <a href="/terms.html">Terms of Service</a>
          <a href="/sitemap.xml">XML Sitemap</a>
        </div>
      </div>
    `;
  }

  function renderFloatingWidgets() {
    if (!document.querySelector('.floating-actions')) {
      const actions = document.createElement('div');
      actions.className = 'floating-actions';
      actions.innerHTML = `
        <div class="fab-wrap">
          <a href="https://wa.me/${BRAND.phone.replace('+', '')}?text=Hello%20Property%20Finder%20Real%20Estate,%20I%20am%20inquiring%20about%20a%20property." target="_blank" rel="noopener" class="fab fab-whatsapp" aria-label="Chat on WhatsApp">&#128172;</a>
        </div>
        <div class="fab-wrap">
          <a href="tel:${BRAND.phone}" class="fab fab-call" aria-label="Call Direct Helpline">&#128222;</a>
        </div>
      `;
      document.body.appendChild(actions);
    }

    if (!document.getElementById('backToTop')) {
      const btt = document.createElement('button');
      btt.id = 'backToTop';
      btt.setAttribute('aria-label', 'Back to top of page');
      btt.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
      document.body.appendChild(btt);
    }

    if (!document.getElementById('lightbox')) {
      const lightbox = document.createElement('div');
      lightbox.id = 'lightbox';
      lightbox.innerHTML = `
        <button class="lightbox-close" aria-label="Close Lightbox" style="position:absolute;top:20px;right:24px;background:none;border:none;color:#FFFFFF;font-size:32px;cursor:pointer;line-height:1">&times;</button>
        <img id="lightboxImg" src="" alt="Property Visual Enclosure" style="max-width:92%;max-height:88vh;object-fit:contain;border-radius:8px">
      `;
      document.body.appendChild(lightbox);
    }
  }


  function renderAssistantWidget() {
    if (document.getElementById('pfreAssistant')) return;

    const assistant = document.createElement('section');
    assistant.id = 'pfreAssistant';
    assistant.className = 'pfre-assistant';
    assistant.innerHTML = `
      <button type="button" class="pfre-assistant-toggle" id="pfreAssistantToggle"
        aria-label="Open PFRE property assistant" aria-expanded="false" aria-controls="pfreAssistantPanel">
        <span aria-hidden="true">✦</span><span class="pfre-assistant-toggle-label">PFRE Assistant</span>
      </button>
      <section class="pfre-assistant-panel" id="pfreAssistantPanel" role="dialog"
        aria-modal="false" aria-labelledby="pfreAssistantTitle" hidden>
        <header class="pfre-assistant-header">
          <div><strong id="pfreAssistantTitle">PFRE Property Assistant</strong>
            <small>Guided help • Mumbai properties</small></div>
          <button type="button" id="pfreAssistantClose" aria-label="Close assistant">×</button>
        </header>
        <div class="pfre-assistant-messages" id="pfreAssistantMessages" aria-live="polite">
          <p class="pfre-assistant-bubble">Hello! I can guide you to the right PFRE service. What would you like help with?</p>
        </div>
        <div class="pfre-assistant-options" id="pfreAssistantOptions">
          <button type="button" data-pfre-intent="buy">Buy a property</button>
          <button type="button" data-pfre-intent="rent">Rent a property</button>
          <button type="button" data-pfre-intent="sell">Sell or rent out</button>
          <button type="button" data-pfre-intent="commercial">Commercial property</button>
          <button type="button" data-pfre-intent="documents">Agreement & documentation</button>
          <button type="button" data-pfre-intent="contact">Contact PFRE</button>
        </div>
        <form class="pfre-assistant-form" id="pfreAssistantForm">
          <input id="pfreAssistantInput" type="text" maxlength="300"
            placeholder="Type a property-related question…" aria-label="Type a property-related question">
          <button type="submit">Send</button>
        </form>
        <p class="pfre-assistant-note">Guided information only — not a live AI or property-availability service.</p>
      </section>`;
    document.body.appendChild(assistant);

    const toggle = assistant.querySelector('#pfreAssistantToggle');
    const panel = assistant.querySelector('#pfreAssistantPanel');
    const messages = assistant.querySelector('#pfreAssistantMessages');
    const options = assistant.querySelector('#pfreAssistantOptions');
    const form = assistant.querySelector('#pfreAssistantForm');
    const input = assistant.querySelector('#pfreAssistantInput');

    const replies = {
      buy: 'For buying, start with your preferred area, budget and BHK requirement. Browse the property listings, then contact PFRE to confirm current availability and details.',
      rent: 'For renting, shortlist your preferred area, monthly budget, BHK and move-in date. Browse rental listings and contact PFRE to confirm current availability, deposit and terms.',
      sell: 'For selling or renting out, prepare the property location, configuration, carpet area, expected price or rent, and ownership details. PFRE can discuss marketing and the next steps with you.',
      commercial: 'For commercial property, tell us the location, required carpet area, intended use, budget and whether you want to buy, lease or rent. Our team can guide you on the next steps.',
      documents: 'For Leave and License registration and property documentation, visit our Agreement Registration page. Requirements, stamp duty and registration charges should be verified for your specific transaction.',
      contact: 'You can call PFRE at ' + BRAND.displayPhone + ', email ' + BRAND.email + ', or message our team on WhatsApp.'
    };

    function addMessage(message, kind) {
      const bubble = document.createElement('p');
      bubble.className = 'pfre-assistant-bubble' + (kind === 'user' ? ' is-user' : '');
      bubble.textContent = message;
      messages.appendChild(bubble);
      messages.scrollTop = messages.scrollHeight;
    }

    function showIntent(intent) {
      const reply = replies[intent];
      if (!reply) return;
      const labels = { buy: 'Buy a property', rent: 'Rent a property', sell: 'Sell or rent out', commercial: 'Commercial property', documents: 'Agreement & documentation', contact: 'Contact PFRE' };
      addMessage(labels[intent], 'user');
      addMessage(reply, 'assistant');
      if (intent === 'buy' || intent === 'rent') {
        const link = document.createElement('a');
        link.className = 'pfre-assistant-link';
        link.href = '/properties.html?type=' + (intent === 'buy' ? 'buy' : 'rent');
        link.textContent = 'Browse ' + (intent === 'buy' ? 'properties for sale' : 'rental properties');
        messages.appendChild(link);
      } else if (intent === 'documents') {
        const link = document.createElement('a');
        link.className = 'pfre-assistant-link';
        link.href = '/agreement-registration.html';
        link.textContent = 'Open agreement registration';
        messages.appendChild(link);
      } else {
        const link = document.createElement('a');
        link.className = 'pfre-assistant-link';
        link.href = 'https://wa.me/' + BRAND.phone.replace('+', '') + '?text=' + encodeURIComponent('Hello PFRE, I need assistance with ' + labels[intent] + '.');
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = 'Continue on WhatsApp';
        messages.appendChild(link);
      }
      messages.scrollTop = messages.scrollHeight;
    }

    function classifyMessage(value) {
      const q = value.toLowerCase();
      if (/\b(buy|purchase|buying|sale|flat for sale)\b/.test(q)) return 'buy';
      if (/\b(rent|rental|tenant|lease|leave and license)\b/.test(q)) return 'rent';
      if (/\b(sell|seller|owner|landlord|list my|rent out)\b/.test(q)) return 'sell';
      if (/\b(commercial|office|shop|warehouse)\b/.test(q)) return 'commercial';
      if (/\b(agreement|registration|stamp duty|documentation|document)\b/.test(q)) return 'documents';
      if (/\b(contact|phone|call|whatsapp|email|address|location|office)\b/.test(q)) return 'contact';
      return null;
    }

    function openPanel() {
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      toggle.setAttribute('aria-label', 'Close PFRE property assistant');
      input.focus();
    }
    function closePanel() {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Open PFRE property assistant');
      toggle.focus();
    }

    toggle.addEventListener('click', () => panel.hidden ? openPanel() : closePanel());
    assistant.querySelector('#pfreAssistantClose').addEventListener('click', closePanel);
    options.addEventListener('click', event => {
      const button = event.target.closest('[data-pfre-intent]');
      if (button) showIntent(button.dataset.pfreIntent);
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const value = input.value.trim();
      if (!value) return;
      addMessage(value, 'user');
      input.value = '';
      const intent = classifyMessage(value);
      if (intent) {
        addMessage(replies[intent], 'assistant');
        const link = document.createElement('a');
        link.className = 'pfre-assistant-link';
        link.href = intent === 'buy' || intent === 'rent'
          ? '/properties.html?type=' + intent
          : intent === 'documents' ? '/agreement-registration.html'
          : 'https://wa.me/' + BRAND.phone.replace('+', '') + '?text=' + encodeURIComponent('Hello PFRE, I need help with: ' + value);
        if (link.href.startsWith('https://wa.me/')) { link.target = '_blank'; link.rel = 'noopener'; }
        link.textContent = intent === 'buy' || intent === 'rent' ? 'Browse listings' : intent === 'documents' ? 'Agreement registration' : 'Continue on WhatsApp';
        messages.appendChild(link);
      } else {
        addMessage('I can currently guide you through buying, renting, selling, commercial property, documentation and contacting PFRE. Please choose one of the options below or message our team for a specific answer.', 'assistant');
      }
      messages.scrollTop = messages.scrollHeight;
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) closePanel();
    });
  }

  function bindBackToTop() {
    const button = document.getElementById('backToTop');
    if (!button || button.dataset.pfreBackToTopBound === 'true') return;

    button.dataset.pfreBackToTopBound = 'true';
    button.type = 'button';
    button.setAttribute('aria-label', 'Back to top of page');
    button.setAttribute('title', 'Back to top');

    function updateVisibility() {
      const visible = window.scrollY > 300;
      button.classList.toggle('show', visible);
      button.classList.toggle('visible', visible);
      button.setAttribute('aria-hidden', String(!visible));
      button.tabIndex = visible ? 0 : -1;
    }

    button.addEventListener('click', function (event) {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    window.addEventListener('scroll', updateVisibility, { passive: true });
    updateVisibility();
  }

  function renderCookiePreferences() {
    if (document.getElementById('pfreCookiePreferences')) return;

    const saved = readCookiePreferences();
    const panel = document.createElement('section');
    panel.id = 'pfreCookiePreferences';
    panel.className = 'pfre-cookie-panel';
    panel.innerHTML = `
      <button type="button" class="pfre-cookie-settings-trigger" id="pfreCookieSettingsTrigger" aria-haspopup="dialog">
        <span aria-hidden="true">⚙</span> Cookie preferences
      </button>
      <div class="pfre-cookie-backdrop" id="pfreCookieBackdrop" hidden>
        <section class="pfre-cookie-dialog" role="dialog" aria-modal="true" aria-labelledby="pfreCookieTitle" aria-describedby="pfreCookieDescription" tabindex="-1">
          <button type="button" class="pfre-cookie-close" id="pfreCookieClose" aria-label="Close cookie preferences">×</button>
          <div class="pfre-cookie-eyebrow">YOUR PRIVACY</div>
          <h2 id="pfreCookieTitle">Cookie preferences</h2>
          <p id="pfreCookieDescription">We use cookies to keep this website working and, with your permission, understand site usage and improve your experience. You can change your choices at any time.</p>
          <div class="pfre-cookie-options">
            <label class="pfre-cookie-option">
              <span><strong>Necessary</strong><small>Required for security, navigation and core website features. These are always active.</small></span>
              <input type="checkbox" checked disabled aria-label="Necessary cookies are always active">
            </label>
            <label class="pfre-cookie-option">
              <span><strong>Analytics</strong><small>Helps us understand website traffic and improve pages and services.</small></span>
              <input type="checkbox" id="pfreCookieAnalytics">
            </label>
            <label class="pfre-cookie-option">
              <span><strong>Marketing</strong><small>Helps measure campaigns and make property information more relevant.</small></span>
              <input type="checkbox" id="pfreCookieMarketing">
            </label>
            <label class="pfre-cookie-option">
              <span><strong>Functional</strong><small>Remembers optional choices and enhances features such as saved preferences.</small></span>
              <input type="checkbox" id="pfreCookieFunctional">
            </label>
          </div>
          <p class="pfre-cookie-policy">Read our <a href="/privacy-policy.html#cookies">Cookie Policy</a> for more information.</p>
          <div class="pfre-cookie-actions">
            <button type="button" class="pfre-cookie-button pfre-cookie-secondary" id="pfreCookieReject">Reject non-essential</button>
            <button type="button" class="pfre-cookie-button pfre-cookie-secondary" id="pfreCookieSave">Save preferences</button>
            <button type="button" class="pfre-cookie-button pfre-cookie-primary" id="pfreCookieAccept">Accept all</button>
          </div>
        </section>
      </div>`;
    document.body.appendChild(panel);

    const backdrop = panel.querySelector('#pfreCookieBackdrop');
    const dialog = panel.querySelector('.pfre-cookie-dialog');
    const trigger = panel.querySelector('#pfreCookieSettingsTrigger');
    const analytics = panel.querySelector('#pfreCookieAnalytics');
    const marketing = panel.querySelector('#pfreCookieMarketing');
    const functional = panel.querySelector('#pfreCookieFunctional');
    let previousFocus = null;

    function readCookiePreferences() {
      try {
        const value = JSON.parse(localStorage.getItem('pfre_cookie_prefs') || 'null');
        if (!value || value.version !== 1) return null;
        return { necessary: true, analytics: !!value.analytics, marketing: !!value.marketing, functional: !!value.functional };
      } catch (_) { return null; }
    }
    function openDialog() {
      previousFocus = document.activeElement;
      const current = readCookiePreferences() || { analytics: false, marketing: false, functional: false };
      analytics.checked = current.analytics;
      marketing.checked = current.marketing;
      functional.checked = current.functional;
      backdrop.hidden = false;
      document.body.classList.add('pfre-cookie-open');
      dialog.focus();
      panel.querySelector('#pfreCookieClose').focus();
    }
    function closeDialog() {
      backdrop.hidden = true;
      document.body.classList.remove('pfre-cookie-open');
      if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
    }
    function savePreferences(values) {
      const preferences = {
        version: 1,
        necessary: true,
        analytics: !!values.analytics,
        marketing: !!values.marketing,
        functional: !!values.functional,
        updatedAt: new Date().toISOString()
      };
      try {
        localStorage.setItem('pfre_cookie_prefs', JSON.stringify(preferences));
        localStorage.setItem('pfre_cookie_consent', 'saved');
      } catch (error) {
        console.warn('PFRE cookie preferences could not be saved:', error);
      }
      window.PFRECookieConsent = window.PFRECookieConsent || {};
      window.PFRECookieConsent.preferences = preferences;
      window.dispatchEvent(new CustomEvent('pfre:cookie-consent-changed', { detail: preferences }));
      closeDialog();
    }

    trigger.addEventListener('click', openDialog);
    panel.querySelector('#pfreCookieClose').addEventListener('click', closeDialog);
    backdrop.addEventListener('click', event => { if (event.target === backdrop) closeDialog(); });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !backdrop.hidden) closeDialog();
    });
    panel.querySelector('#pfreCookieAccept').addEventListener('click', () => savePreferences({ analytics: true, marketing: true, functional: true }));
    panel.querySelector('#pfreCookieReject').addEventListener('click', () => savePreferences({ analytics: false, marketing: false, functional: false }));
    panel.querySelector('#pfreCookieSave').addEventListener('click', () => savePreferences({ analytics: analytics.checked, marketing: marketing.checked, functional: functional.checked }));

    window.PFRECookieConsent = {
      getPreferences: () => readCookiePreferences() || { necessary: true, analytics: false, marketing: false, functional: false },
      hasConsent: category => category === 'necessary' || !!(readCookiePreferences() || {})[category],
      open: openDialog
    };
    if (!saved) openDialog();
  }

  function bindMobileNavigation() {
    const hamburger = document.querySelector('.navbar .hamburger');
    const menu = document.querySelector('.navbar .mobile-menu');
    if (!hamburger || !menu || hamburger.dataset.bound === 'true') return;
    hamburger.dataset.bound = 'true';

    const closeMenu = (returnFocus = false) => {
      menu.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
      hamburger.setAttribute('aria-label', 'Open mobile menu');
      menu.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('mobile-nav-open');
      if (returnFocus) hamburger.focus();
    };

    const openMenu = () => {
      menu.classList.add('open');
      hamburger.setAttribute('aria-expanded', 'true');
      hamburger.setAttribute('aria-label', 'Close mobile menu');
      menu.setAttribute('aria-hidden', 'false');
      document.body.classList.add('mobile-nav-open');
      const firstLink = menu.querySelector('a');
      if (firstLink) firstLink.focus({ preventScroll: true });
    };

    menu.setAttribute('aria-hidden', 'true');
    hamburger.addEventListener('click', () => {
      if (menu.classList.contains('open')) closeMenu();
      else openMenu();
    });
    menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => closeMenu()));
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.classList.contains('open')) {
        event.preventDefault();
        closeMenu(true);
      }
      if (event.key === 'Tab' && menu.classList.contains('open')) {
        const focusable = Array.from(menu.querySelectorAll('a[href],button:not([disabled])'));
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first.focus();
        }
      }
    });
    document.addEventListener('click', event => {
      if (menu.classList.contains('open') &&
          !menu.contains(event.target) &&
          !hamburger.contains(event.target)) closeMenu();
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 768) closeMenu();
    });
  }

  function loadGlobalCommandPalette() {
    if (document.querySelector('script[data-pfre-command-palette]')) return;
    const script = document.createElement('script');
    script.src = '/js/command-palette.js';
    script.defer = true;
    script.setAttribute('data-pfre-command-palette', 'true');
    document.body.appendChild(script);
  }

  document.addEventListener('DOMContentLoaded', function () {
    renderNavbar();
    renderFooter();
    renderFloatingWidgets();
    renderAssistantWidget();
    bindBackToTop();
    renderCookiePreferences();
    bindMobileNavigation();
    loadGlobalCommandPalette();
  });
})(window, document);
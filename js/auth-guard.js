
/**
 * js/auth-guard.js
 * Property Finder Real Estate — Server-Verified Access Control
 *
 * Browser storage is used only for display metadata.
 * Authorization is verified by /api/auth/session.
 */

(function (window, document) {
  'use strict';

  const LOGIN_ROUTE = '/login.html';
  const SESSION_ENDPOINT = '/api/auth/session';
  const LOGOUT_ENDPOINT = '/api/auth/logout';
  const SESSION_KEY = 'pfre_session';

  const ROUTE_PERMISSIONS = {
    'admin.html': ['super_admin', 'admin'],
    'crm.html': ['super_admin', 'admin', 'agent'],
    'contacts.html': ['super_admin', 'admin', 'agent'],
    'finance.html': ['super_admin'],
    'hrms.html': ['super_admin', 'admin'],
    'schedule.html': ['super_admin', 'admin', 'agent'],
    'agreement-registration.html': ['super_admin', 'admin'],
    'inventory.html': ['super_admin', 'admin'],
    'analytics.html': ['super_admin', 'admin'],
    'price-trends.html': ['super_admin', 'admin'],
    'reminders.html': ['super_admin', 'admin', 'agent'],
    'email-templates.html': ['super_admin', 'admin'],
    'cms.html': ['super_admin', 'admin']
  };

  function getPageName() {
    const path = window.location.pathname;
    let name = path.split('/').pop() || 'index.html';

    if (!name.includes('.')) {
      name += '.html';
    }

    return name;
  }

  function clearLocalSession() {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem('pfre_auth_token');
    sessionStorage.removeItem('pfre_admin_authenticated');
  }

  function redirectToLogin(reason) {
    const page = getPageName();
    const query = new URLSearchParams({
      redirect: page,
      reason: reason
    });

    window.location.replace(`${LOGIN_ROUTE}?${query.toString()}`);
  }

  function saveDisplayMetadata(user) {
    const session = {
      name: String(user.name || user.email || 'Staff User'),
      email: String(user.email || ''),
      role: user.role,
      permissions: Array.isArray(user.permissions)
        ? user.permissions
        : [],
      expiresAt: Date.now() + (12 * 60 * 60 * 1000)
    };

    // Display information only. This is not proof of authorization.
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));

    return session;
  }

  function applyUiDecorations(session) {
    document.querySelectorAll('[data-user-name]').forEach(function (el) {
      el.textContent = session.name || 'Staff User';
    });

    document.querySelectorAll('[data-user-email]').forEach(function (el) {
      el.textContent = session.email || '';
    });

    document.querySelectorAll('[data-user-role]').forEach(function (el) {
      const labels = {
        super_admin: 'Super Admin / Owner',
        admin: 'Operations Admin',
        agent: 'Consultant'
      };

      el.textContent = labels[session.role] || 'Staff User';
    });

    document.querySelectorAll('[data-min-role]').forEach(function (el) {
      const minRole = el.getAttribute('data-min-role');

      if (minRole === 'super_admin' && session.role !== 'super_admin') {
        el.style.display = 'none';
      }

      if (minRole === 'admin' && session.role === 'agent') {
        el.style.display = 'none';
      }
    });

    const avatarEls = document.querySelectorAll(
      '#agentAvatar, .sb-avatar, .user-avatar-text'
    );

    if (session.name) {
      const parts = session.name.trim().split(/\s+/);
      const initials = parts.length > 1
        ? parts[0][0] + parts[parts.length - 1][0]
        : parts[0].slice(0, 2);

      avatarEls.forEach(function (el) {
        el.textContent = initials.toUpperCase();
      });
    }
  }

  async function verifyServerSession() {
    const response = await fetch(SESSION_ENDPOINT, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        Accept: 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error('Session verification failed.');
    }

    const result = await response.json();

    if (
      result.success !== true ||
      !result.user ||
      !['super_admin', 'admin', 'agent'].includes(result.user.role) ||
      !result.user.email
    ) {
      throw new Error('Invalid session response.');
    }

    return result.user;
  }

  async function enforceRouteGuard() {
    const page = getPageName();
    const requiredRoles = ROUTE_PERMISSIONS[page];

    // Pages not listed here are not restricted by this client-side guard.
    if (!requiredRoles) return;

    // Avoid briefly displaying a protected page while checking the session.
    document.documentElement.style.visibility = 'hidden';

    try {
      const user = await verifyServerSession();
      const session = saveDisplayMetadata(user);

      if (!requiredRoles.includes(session.role)) {
        clearLocalSession();

        if (session.role === 'agent') {
          window.location.replace('/crm.html');
        } else {
          redirectToLogin('unauthorized');
        }

        return;
      }

      function initIdleSessionMonitor() {
        const IDLE_LIMIT_MS = 30 * 60 * 1000;
        const WARNING_BEFORE_MS = 5 * 60 * 1000;
        let idleTimer = null;
        let logoutTimer = null;
        let countdownTimer = null;
        let remainingSeconds = 300;
        let warning = null;

        function createWarning() {
          if (warning) return warning;
          const style = document.createElement('style');
          style.textContent = [
            '#pfreIdleWarning{position:fixed;inset:0;z-index:10050;background:rgba(15,23,42,.62);display:none;align-items:center;justify-content:center;padding:18px}',
            '#pfreIdleWarning .pfre-idle-card{width:min(100%,420px);background:var(--card,#fff);color:var(--text,#0f172a);border:1px solid var(--border,#dbe3ed);border-radius:16px;padding:24px;box-shadow:0 18px 60px rgba(0,0,0,.25)}',
            '#pfreIdleWarning h2{font-size:18px;margin:0 0 8px}',
            '#pfreIdleWarning p{font-size:13px;line-height:1.55;color:var(--muted,#64748b);margin:0 0 16px}',
            '#pfreIdleCountdown{font-size:28px;font-weight:800;margin:8px 0 18px;color:#dc2626;font-variant-numeric:tabular-nums}',
            '#pfreIdleWarning .pfre-idle-actions{display:flex;gap:10px;flex-wrap:wrap}',
            '#pfreIdleWarning button{border:0;border-radius:8px;padding:10px 14px;font-weight:700;cursor:pointer}',
            '#pfreIdleStay{background:#1155CC;color:#fff}',
            '#pfreIdleLogout{background:transparent;color:inherit;border:1px solid var(--border,#dbe3ed)}'
          ].join('');
          document.head.appendChild(style);

          const overlay = document.createElement('div');
          overlay.id = 'pfreIdleWarning';
          overlay.setAttribute('role', 'presentation');
          overlay.innerHTML = '<section class="pfre-idle-card" role="alertdialog" aria-modal="true" aria-labelledby="pfreIdleTitle" aria-describedby="pfreIdleDescription">' +
            '<h2 id="pfreIdleTitle">Are you still there?</h2>' +
            '<p id="pfreIdleDescription">For security, PFRE will sign you out after 30 minutes of inactivity. Your session will end in:</p>' +
            '<div id="pfreIdleCountdown" aria-live="off">05:00</div>' +
            '<div class="pfre-idle-actions"><button type="button" id="pfreIdleStay">Stay Logged In</button><button type="button" id="pfreIdleLogout">Log Out</button></div>' +
            '</section>';
          document.body.appendChild(overlay);
          overlay.querySelector('#pfreIdleStay').addEventListener('click', async function () {
            const button = this;
            button.disabled = true;
            button.textContent = 'Checking session…';
            try {
              const user = await verifyServerSession();
              if (!user || !['super_admin', 'admin', 'agent'].includes(user.role)) {
                throw new Error('Session is no longer valid.');
              }
              const refreshed = saveDisplayMetadata(user);
              applyUiDecorations(refreshed);
              resetIdleTimer();
            } catch (error) {
              window.pfreLogout();
            } finally {
              button.disabled = false;
              button.textContent = 'Stay Logged In';
            }
          });
          overlay.querySelector('#pfreIdleLogout').addEventListener('click', function () {
            window.pfreLogout();
          });
          return overlay;
        }

        function hideWarning() {
          if (warning) warning.style.display = 'none';
          if (countdownTimer) clearInterval(countdownTimer);
          countdownTimer = null;
        }

        function showWarning() {
          warning = createWarning();
          warning.style.display = 'flex';
          remainingSeconds = WARNING_BEFORE_MS / 1000;
          const counter = warning.querySelector('#pfreIdleCountdown');
          function paintCountdown() {
            const minutes = Math.floor(remainingSeconds / 60);
            const seconds = remainingSeconds % 60;
            counter.textContent = String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
          }
          paintCountdown();
          countdownTimer = window.setInterval(function () {
            remainingSeconds -= 1;
            paintCountdown();
            if (remainingSeconds <= 0) {
              clearInterval(countdownTimer);
              countdownTimer = null;
              window.pfreLogout();
            }
          }, 1000);
          window.setTimeout(function () {
            const stay = warning && warning.querySelector('#pfreIdleStay');
            if (warning && warning.style.display === 'flex' && stay) stay.focus();
          }, 0);
        }

        function resetIdleTimer() {
          if (idleTimer) clearTimeout(idleTimer);
          if (logoutTimer) clearTimeout(logoutTimer);
          hideWarning();
          idleTimer = window.setTimeout(showWarning, IDLE_LIMIT_MS - WARNING_BEFORE_MS);
          logoutTimer = window.setTimeout(function () {
            window.pfreLogout();
          }, IDLE_LIMIT_MS);
        }

        let lastPointerReset = 0;
        ['keydown', 'click', 'touchstart', 'scroll'].forEach(function (eventName) {
          window.addEventListener(eventName, resetIdleTimer, { passive: true });
        });
        window.addEventListener('mousemove', function () {
          const now = Date.now();
          if (now - lastPointerReset < 1000) return;
          lastPointerReset = now;
          resetIdleTimer();
        }, { passive: true });
        window.addEventListener('storage', function (event) {
          if (event.key === SESSION_KEY && !event.newValue) window.pfreLogout();
        });
        resetIdleTimer();
      }

      function showProtectedPage() {
        applyUiDecorations(session);
        document.documentElement.style.visibility = '';
        initIdleSessionMonitor();
      }

      if (document.readyState === 'loading') {
        document.addEventListener(
          'DOMContentLoaded',
          showProtectedPage,
          { once: true }
        );
      } else {
        showProtectedPage();
      }
    } catch (error) {
      clearLocalSession();
      redirectToLogin('unauthenticated');
    }
  }

  window.pfreLogout = async function () {
    try {
      await fetch(LOGOUT_ENDPOINT, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          Accept: 'application/json'
        }
      });
    } catch (error) {
      // Always clear local display data and leave the protected page.
    } finally {
      clearLocalSession();
      window.location.replace(LOGIN_ROUTE);
    }
  };

  window.pfreAuth = {
    getUser: function () {
      try {
        const raw = localStorage.getItem(SESSION_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (error) {
        return null;
      }
    },
    logout: window.pfreLogout,
    hasRole: function (role) {
      const user = window.pfreAuth.getUser();
      return Boolean(user && user.role === role);
    }
  };

  enforceRouteGuard();
})(window, document);
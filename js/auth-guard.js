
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
    // Storage is optional display state. Storage failures must never block
    // server-side authentication handling or navigation.
    try { localStorage.removeItem(SESSION_KEY); } catch (_) {}
    try { sessionStorage.removeItem('pfre_auth_token'); } catch (_) {}
    try { sessionStorage.removeItem('pfre_admin_authenticated'); } catch (_) {}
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
    // Private browsing, storage restrictions, or quota errors must not
    // prevent an already server-verified user from opening the page.
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch (_) {}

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

  async function verifyServerSession(statusScreen) {
    let controller = null;
    let timeout = null;
    const detail = statusScreen.querySelector('#pfre-auth-detail');

    if (detail) detail.textContent = 'Contacting the secure session endpoint…';

    if (typeof AbortController === 'function') {
      controller = new AbortController();
    }

    // Use a Promise.race deadline as well as AbortController. Some mobile
    // browser/network combinations do not settle fetch promptly after abort().
    const request = (async () => {
      const response = await fetch(SESSION_ENDPOINT, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        ...(controller ? { signal: controller.signal } : {})
      });

      if (!response.ok) {
        throw new Error('Session endpoint returned HTTP ' + response.status + '.');
      }

      if (detail) detail.textContent = 'Session endpoint responded. Validating the response…';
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
    })();

    const deadline = new Promise((_, reject) => {
      timeout = window.setTimeout(() => {
        if (controller) controller.abort();
        reject(new Error('Session verification timed out after 8 seconds. Please sign in again.'));
      }, 8000);
    });

    try {
      return await Promise.race([request, deadline]);
    } catch (error) {
      if (error && error.name === 'AbortError') {
        throw new Error('Session verification timed out after 8 seconds. Please sign in again.');
      }
      throw error;
    } finally {
      if (timeout !== null) window.clearTimeout(timeout);
    }
  }

  async function enforceRouteGuard() {
    const page = getPageName();
    const requiredRoles = ROUTE_PERMISSIONS[page];

    // Pages not listed here are not restricted by this client-side guard.
    if (!requiredRoles) return;

    // Keep protected content hidden, but show a visible status screen.
    // This avoids an apparently blank page while the server verifies the session.
    document.documentElement.style.visibility = 'visible';
    document.body.style.visibility = 'hidden';

    const statusScreen = document.createElement('div');
    statusScreen.id = 'pfre-auth-check-screen';
    statusScreen.setAttribute('role', 'status');
    statusScreen.setAttribute('aria-live', 'polite');
    statusScreen.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:2147483647',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:24px',
      'background:#070c14',
      'color:#e2e8f0',
      'font:500 15px/1.6 Inter,system-ui,sans-serif',
      'text-align:center',
      'visibility:visible'
    ].join(';');
    statusScreen.innerHTML = '<div style="max-width:340px"><div style="font-size:30px;margin-bottom:14px">🔐</div><strong id="pfre-auth-title" style="display:block;font-size:18px;margin-bottom:8px">Checking secure session</strong><span id="pfre-auth-detail" style="display:block;color:#94a3b8">Starting browser authentication check…</span><a href="/login.html" style="display:inline-block;margin-top:18px;color:#93c5fd;text-decoration:underline">Return to sign in</a></div>';
    document.body.appendChild(statusScreen);

    try {
      const user = await verifyServerSession(statusScreen);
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

      function showProtectedPage() {
        applyUiDecorations(session);
        document.body.style.visibility = '';
        document.documentElement.style.visibility = '';
        statusScreen.remove();
      }

      // The guard is loaded at the end of the page after protected markup exists.
      // Reveal immediately after server verification; waiting for DOMContentLoaded
      // can leave the full-screen lock overlay stuck on mobile browsers.
      showProtectedPage();
    } catch (error) {
      clearLocalSession();
      const title = statusScreen.querySelector('#pfre-auth-title');
      const detail = statusScreen.querySelector('#pfre-auth-detail');
      if (title) title.textContent = 'Session check could not complete';
      if (detail) detail.textContent = (error && error.message)
        ? error.message
        : 'An unexpected browser error stopped authentication. Use the sign-in link below and try again.';
      console.error('[PFRE auth guard] Session verification error:', error);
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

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

  async function verifyServerSession() {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(SESSION_ENDPOINT, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          Accept: 'application/json'
        },
        signal: controller.signal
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
    } catch (error) {
      if (error && error.name === 'AbortError') {
        throw new Error('Session verification timed out. Please sign in again.');
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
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
    statusScreen.innerHTML = '<div style="max-width:320px"><div style="font-size:30px;margin-bottom:14px">🔐</div><strong style="display:block;font-size:18px;margin-bottom:8px">Checking secure session</strong><span style="color:#94a3b8">Please wait while PFRE verifies your access. If verification fails, you will be redirected to sign in.</span></div>';
    document.body.appendChild(statusScreen);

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
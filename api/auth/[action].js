/**
 * Consolidated PFRE authentication routes.
 * Keeps /api/auth/login, /api/auth/logout and /api/auth/session URLs
 * while deploying as one Vercel Serverless Function.
 */
import loginHandler from '../../lib/auth-login.js';
import logoutHandler from '../../lib/auth-logout.js';
import sessionHandler from '../../lib/auth-session.js';
import { requestPasswordSetup, completePasswordSetup } from '../../lib/auth/password-flow.js';

const handlers = {
  login: loginHandler,
  logout: logoutHandler,
  session: sessionHandler,
  'request-password-setup': requestPasswordSetup,
  'complete-password-setup': completePasswordSetup
};

export default async function handler(req, res) {
  const rawAction = req.query?.action;
  const action = Array.isArray(rawAction) ? rawAction[0] : rawAction;
  const selected = handlers[String(action || '').toLowerCase()];

  if (!selected) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(404).json({
      success: false,
      message: 'Unknown authentication action.'
    });
  }

  return selected(req, res);
}

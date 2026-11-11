/**
 * Explicit PFRE session verification endpoint.
 * Kept as a concrete route so /api/auth/session does not depend on
 * dynamic [action] route parameter handling.
 */
import sessionHandler from '../../lib/auth-session.js';

export default async function handler(req, res) {
  return sessionHandler(req, res);
}

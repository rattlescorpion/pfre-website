import configurationsHandler from '../lib/project-configurations-handler.js';
import nearbyHandler from '../lib/project-nearby-handler.js';
import landReferencesHandler from '../lib/project-land-references-handler.js';

const handlers = {
  configurations: configurationsHandler,
  'nearby-places': nearbyHandler,
  'land-references': landReferencesHandler
};
export default async function handler(req, res) {
  const raw = req.query?.action;
  const action = String(Array.isArray(raw) ? raw[0] : raw || '').toLowerCase();
  const selected = handlers[action];
  if (!selected) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(404).json({ success: false, error: 'Unknown project-data action.' });
  }
  return selected(req, res);
}

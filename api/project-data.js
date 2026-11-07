/**
 * PFRE project API dispatcher.
 * Keeps the existing public API paths while using one Vercel Serverless Function.
 */
import projects from '../lib/project-api/projects.js';
import configurations from '../lib/project-api/configurations.js';
import landReferences from '../lib/project-api/land-references.js';
import nearbyPlaces from '../lib/project-api/nearby-places.js';

const handlers = {
  projects,
  configurations,
  'land-references': landReferences,
  'nearby-places': nearbyPlaces
};

export default async function handler(req, res) {
  const resource = typeof req.query?.resource === 'string' ? req.query.resource : '';
  const selected = handlers[resource];

  if (!selected) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(404).json({
      success: false,
      message: 'Unknown project API resource.'
    });
  }

  return selected(req, res);
}

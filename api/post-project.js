/**
 * Deprecated legacy project publishing endpoint.
 *
 * The previous implementation mixed tenant-owned PostgreSQL records with a
 * shared GitHub JSON file and used a separate HMAC role parser. It is disabled
 * to prevent cross-tenant writes and schema corruption.
 *
 * Public catalogue reads are available from /api/project-publications and only
 * return records explicitly approved and published in project_publications.
 * The existing static /data/projects.json remains unchanged until the new
 * publication workflow and front-end integration are deployed.
 */
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Deprecation', 'true');
  res.setHeader('Sunset', 'Thu, 31 Dec 2026 23:59:59 GMT');
  res.setHeader('Link', '</api/project-publications>; rel="successor-version"');
  res.setHeader('Allow', 'GET, POST, PUT, DELETE, OPTIONS');

  return res.status(410).json({
    success: false,
    error: 'LEGACY_PROJECT_API_RETIRED',
    message: 'The legacy project API is disabled. Use the tenant-scoped project publication workflow.'
  });
}

/**
 * api/admin-status.js
 * PFRE — Read-only database and GitHub backup health check.
 * Does not create, update, or delete database rows or repository files.
 */
import crypto from 'node:crypto';
import { Pool } from 'pg';

const COOKIE_NAME = '__Host-pfre_session';
let pool;

function getCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

function safeEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function verifySession(token, secret) {
  if (!token || !secret || secret.length < 32) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  const expected = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  if (!safeEqual(signature, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload || typeof payload.email !== 'string' ||
        !Number.isFinite(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000) ||
        !['owner', 'admin'].includes(payload.role)) return null;
    return payload;
  } catch {
    return null;
  }
}

function getPool(connectionString) {
  if (!pool) {
    pool = new Pool({
      connectionString,
      ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true },
      max: 2,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 5000
    });
  }
  return pool;
}

async function checkDatabase() {
  const connectionString = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    return { status: 'not_configured', propertyCount: null, message: 'Database connection is not configured.' };
  }

  try {
    const db = getPool(connectionString);
    await db.query('SELECT 1 AS ok');
    let propertyCount = null;
    let countMessage = 'Database connection is healthy; property count could not be read.';
    try {
      const result = await db.query('SELECT COUNT(*)::int AS count FROM properties');
      propertyCount = result.rows[0]?.count ?? null;
      countMessage = 'Database connection is healthy.';
    } catch {
      countMessage = 'Database connection is healthy; property count is unavailable (table may not exist yet).';
    }
    return { status: 'ok', propertyCount, message: countMessage };
  } catch {
    return { status: 'error', propertyCount: null, message: 'Database connection check failed. Review server configuration and database availability.' };
  }
}

async function checkGithubBackup() {
  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.REPO_OWNER;
  const repo = process.env.REPO_NAME;
  const branch = process.env.GITHUB_BRANCH || 'main';

  if (!token || !owner || !repo) {
    return { status: 'not_configured', propertyCount: null, message: 'GitHub backup credentials or repository settings are not configured.' };
  }

  try {
    const endpoint = new URL(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/data/properties.json`
    );
    endpoint.searchParams.set('ref', branch);
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'PFRE-Admin-Status'
      },
      signal: AbortSignal.timeout(7000)
    });

    if (!response.ok) {
      return {
        status: 'error',
        propertyCount: null,
        message: response.status === 404
          ? 'GitHub backup file was not found for the configured repository and branch.'
          : 'GitHub backup check failed. Verify repository access and configuration.'
      };
    }

    const file = await response.json();
    if (file.encoding !== 'base64' || typeof file.content !== 'string') {
      return { status: 'error', propertyCount: null, message: 'GitHub backup file format is not recognized.' };
    }
    const parsed = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
    if (!Array.isArray(parsed)) {
      return { status: 'error', propertyCount: null, message: 'GitHub backup file is not a valid property list.' };
    }
    return { status: 'ok', propertyCount: parsed.length, message: 'GitHub backup file is accessible and valid.' };
  } catch {
    return { status: 'error', propertyCount: null, message: 'GitHub backup check failed due to a network or file-format issue.' };
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, message: 'Method not allowed.' });
  }

  const session = verifySession(getCookie(req, COOKIE_NAME), process.env.SESSION_SECRET);
  if (!session) {
    return res.status(401).json({ success: false, message: 'Your session is invalid or has expired.' });
  }

  const [database, githubBackup] = await Promise.all([checkDatabase(), checkGithubBackup()]);
  return res.status(200).json({
    success: true,
    checkedAt: new Date().toISOString(),
    database,
    githubBackup
  });
}

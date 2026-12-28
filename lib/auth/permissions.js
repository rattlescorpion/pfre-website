export function hasPermission(context, permissionKey) {
  return Boolean(
    context &&
    Array.isArray(context.permissions) &&
    context.permissions.includes(permissionKey)
  );
}

export function requirePermission(context, permissionKey) {
  if (hasPermission(context, permissionKey)) return;
  const error = new Error('PERMISSION_DENIED');
  error.statusCode = 403;
  throw error;
}

export function permissionErrorResponse(res, error) {
  const code = error?.message || '';
  const status = error?.statusCode || (
    code === 'AUTHENTICATION_REQUIRED' ? 401 :
    code === 'PERMISSION_DENIED' || code === 'ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED' ? 403 :
    code === 'ORGANIZATION_SELECTION_REQUIRED' ? 409 :
    code === 'DATABASE_NOT_CONFIGURED' || code === 'SESSION_CONFIGURATION_ERROR' ? 503 : 500
  );
  const messages = {
    AUTHENTICATION_REQUIRED: 'Authentication required. Please sign in again.',
    PERMISSION_DENIED: 'You do not have permission to perform this action.',
    ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED: 'Your account does not have an active organisation membership.',
    ORGANIZATION_SELECTION_REQUIRED: 'Your account belongs to more than one organisation. Select an organisation before continuing.',
    DATABASE_NOT_CONFIGURED: 'PostgreSQL is not configured.',
    SESSION_CONFIGURATION_ERROR: 'Authentication is not configured on the server.',
    TENANT_DATABASE_CONTEXT_MISMATCH: 'The database tenant context does not match the authenticated organisation.'
  };
  return res.status(status).json({
    success: false,
    error: messages[code] || 'The request could not be completed.'
  });
}

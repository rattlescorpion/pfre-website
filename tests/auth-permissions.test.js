import test from 'node:test';
import assert from 'node:assert/strict';

import {
  hasPermission,
  requirePermission,
  permissionErrorResponse
} from '../lib/auth/permissions.js';

test('requires an exact permission grant', () => {
  assert.equal(hasPermission({ permissions: ['contacts.view'] }, 'contacts.view'), true);
  assert.equal(hasPermission({ permissions: ['contacts.view'] }, 'contacts.delete'), false);
});

test('does not treat wildcard or malformed permissions as an implicit grant', () => {
  assert.equal(hasPermission({ permissions: ['*'] }, 'contacts.view'), false);
  assert.equal(hasPermission({ permissions: '*' }, 'contacts.view'), false);
  assert.equal(hasPermission(null, 'contacts.view'), false);
});

test('throws a forbidden error when a permission is absent', () => {
  assert.throws(
    () => requirePermission({ permissions: ['contacts.view'] }, 'contacts.delete'),
    error => error.message === 'PERMISSION_DENIED' && error.statusCode === 403
  );
});

test('returns the expected safe permission error response', () => {
  const response = {
    statusCode: null,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    }
  };

  permissionErrorResponse(response, new Error('PERMISSION_DENIED'));
  assert.equal(response.statusCode, 403);
  assert.deepEqual(response.payload, {
    success: false,
    error: 'You do not have permission to perform this action.'
  });
});

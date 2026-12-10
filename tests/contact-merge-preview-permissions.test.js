import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasPermission,
  requirePermission
} from '../lib/auth/permissions.js';

test('merge preview requires the dedicated permission', () => {
  assert.equal(hasPermission({ permissions: ['contacts.update'] }, 'contacts.merge.preview'), false);
  assert.throws(
    () => requirePermission({ permissions: ['contacts.update'] }, 'contacts.merge.preview'),
    error => error?.message === 'PERMISSION_DENIED' && error?.statusCode === 403
  );
});

test('owner with the explicit merge-preview permission is authorised', () => {
  const context = {
    roleKey: 'owner',
    organizationId: 'org-fixture',
    permissions: ['contacts.merge.preview']
  };
  assert.equal(hasPermission(context, 'contacts.merge.preview'), true);
  assert.doesNotThrow(() => requirePermission(context, 'contacts.merge.preview'));
});

test('missing, malformed and unrelated permission contexts fail closed', () => {
  for (const context of [null, undefined, {}, { permissions: null }, { permissions: 'contacts.merge.preview' }]) {
    assert.equal(hasPermission(context, 'contacts.merge.preview'), false);
    assert.throws(
      () => requirePermission(context, 'contacts.merge.preview'),
      error => error?.message === 'PERMISSION_DENIED'
    );
  }
});

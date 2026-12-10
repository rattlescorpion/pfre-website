import test from 'node:test';
import assert from 'node:assert/strict';
import { requireOmniImportPermission } from '../lib/omni-import-handler.js';

test('import staging, review and commit require dedicated capabilities', () => {
  const cases = [
    ['GET', undefined, 'contacts.import.view'],
    ['POST', undefined, 'contacts.import.stage'],
    ['PATCH', 'approve', 'contacts.import.review'],
    ['PATCH', 'reject', 'contacts.import.review'],
    ['PATCH', 'link_existing', 'contacts.import.review'],
    ['PATCH', 'commit', 'contacts.import.commit']
  ];
  for (const [method, action, required] of cases) {
    assert.throws(
      () => requireOmniImportPermission({ permissions: ['contacts.create','contacts.update','contacts.view'] }, method, action),
      error => error?.message === 'PERMISSION_DENIED'
    );
    const permissions = [required];
    if (action === 'commit') permissions.push('contacts.create');
    assert.doesNotThrow(() => requireOmniImportPermission({ permissions }, method, action));
  }
});

test('import commit also requires canonical contact creation permission', () => {
  assert.throws(
    () => requireOmniImportPermission({ permissions: ['contacts.import.commit'] }, 'PATCH', 'commit'),
    error => error?.message === 'PERMISSION_DENIED'
  );
});

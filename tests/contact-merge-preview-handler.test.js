import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidContactId,
  quoteIdentifier
} from '../lib/contact-merge-preview-handler.js';

test('accepts canonical PFRE contact identifiers and rejects malformed values', () => {
  assert.equal(isValidContactId('c-abc123'), true);
  assert.equal(isValidContactId('contact:2026-01'), true);
  assert.equal(isValidContactId(''), false);
  assert.equal(isValidContactId('   '), false);
  assert.equal(isValidContactId('x'.repeat(65)), false);
  assert.equal(isValidContactId('../contacts'), false);
  assert.equal(isValidContactId(null), false);
});

test('quotes catalog identifiers without allowing SQL identifier injection', () => {
  assert.equal(quoteIdentifier('contact_phone_numbers'), '"contact_phone_numbers"');
  assert.equal(quoteIdentifier('odd"name'), '"odd""name"');
});

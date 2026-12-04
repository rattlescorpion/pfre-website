import test from 'node:test';
import assert from 'node:assert/strict';
import { readBundledPublicCatalogue } from '../lib/public-property-catalogue.js';

test('loads the bundled public property catalogue without deleted records', () => {
  const properties = readBundledPublicCatalogue();
  assert.ok(Array.isArray(properties));
  assert.ok(properties.length > 0);
  assert.ok(properties.every(property => property && typeof property.id === 'string'));
  assert.ok(properties.every(property => property.isDeleted !== true));
});

test('respects the requested catalogue limit without mutating source records', () => {
  const limited = readBundledPublicCatalogue(1);
  assert.equal(limited.length, 1);
  assert.ok(limited[0].id);
  assert.notEqual(limited[0], readBundledPublicCatalogue(1)[0]);
});

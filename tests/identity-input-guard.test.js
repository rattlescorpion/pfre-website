import test from 'node:test';
import assert from 'node:assert/strict';
import { hasUnencryptedIdentityNumber } from '../lib/security/identity-input-guard.js';

test('blocks camelCase and snake_case identity-number fields', () => {
  for (const payload of [
    { rems: { panNumber: 'ABCDE1234F' } },
    { pan_number: 'ABCDE1234F' },
    { aadhaarNumber: '123412341234' },
    { passport_number: 'P1234567' },
    { drivingLicenseNumber: 'DL12345' },
    { voter_id: 'ABC1234567' },
    { identityNumber: '123456' }
  ]) assert.equal(hasUnencryptedIdentityNumber(payload), true);
});

test('detects sensitive values in nested objects and arrays', () => {
  assert.equal(hasUnencryptedIdentityNumber({ documents: [{ type: 'PAN', value: { pan: 'ABCDE1234F' } }] }), true);
});

test('allows missing or empty identity fields and ordinary contact details', () => {
  for (const payload of [
    { panNumber: '' },
    { pan_number: null },
    { aadhaar: undefined },
    { name: { displayName: 'Test Contact' }, phones: [{ number: '9999999999' }], emails: [{ address: 'test@example.com' }] }
  ]) assert.equal(hasUnencryptedIdentityNumber(payload), false);
});

test('does not flag unrelated keys that merely contain identity substrings', () => {
  assert.equal(hasUnencryptedIdentityNumber({ identityDocumentType: 'PAN', passportOffice: 'Mumbai' }), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { validateIdentityDocumentCreate } from '../lib/security/identity-document-validation.js';

const valid = {
  contactId: 'contact-001',
  documentTypeCode: 'PAN',
  documentNumber: 'ABCDE1234F',
  nameAsPrinted: 'Sample Person',
  issueDate: '2020-01-01',
  expiryDate: '2030-01-01'
};

test('accepts a valid identity document payload', () => {
  assert.equal(validateIdentityDocumentCreate(valid), null);
});

test('rejects missing contact, type, or identity number', () => {
  assert.match(validateIdentityDocumentCreate({ ...valid, contactId: '' }), /contact ID/);
  assert.match(validateIdentityDocumentCreate({ ...valid, documentTypeCode: 'bad type' }), /document type/);
  assert.match(validateIdentityDocumentCreate({ ...valid, documentNumber: '  ' }), /document number/);
});

test('rejects invalid dates and expiry before issue date', () => {
  assert.match(validateIdentityDocumentCreate({ ...valid, issueDate: '01-01-2020' }), /YYYY-MM-DD/);
  assert.match(validateIdentityDocumentCreate({ ...valid, issueDate: '2025-01-01', expiryDate: '2024-12-31' }), /earlier/);
});

test('rejects unexpected non-text metadata fields', () => {
  assert.match(validateIdentityDocumentCreate({ ...valid, nameAsPrinted: { value: 'Person' } }), /must be text/);
  assert.match(validateIdentityDocumentCreate({ ...valid, issuingAuthority: 42 }), /must be text/);
});

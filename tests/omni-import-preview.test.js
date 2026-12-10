import test from 'node:test';
import assert from 'node:assert/strict';
import { safePreview, reviewPreview } from '../lib/omni-import-handler.js';
import { decryptOmniImportPayload, encryptOmniImportPayload } from '../lib/security/omni-import-encryption.js';

const key = Buffer.alloc(32, 73).toString('base64');
const context = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  sourceType: 'android_contacts_vcf',
  itemType: 'contact',
  fingerprint: 'c'.repeat(64),
  keyVersion: 'preview-test-v1'
};

test('persisted VCF preview contains counts only, not names, organisations or endpoints', () => {
  const payload = {
    name: { displayName: 'Synthetic Private Person' },
    organization: 'Synthetic Confidential Ltd',
    phones: [{ number: '+919999000001' }],
    emails: [{ address: 'private@example.test' }]
  };
  const stored = safePreview('android_contacts_vcf', payload);
  const serialized = JSON.stringify(stored);
  assert.deepEqual(stored, { hasName: true, phoneCount: 1, emailCount: 1 });
  for (const value of ['Synthetic Private Person', 'Synthetic Confidential Ltd', '+919999000001', 'private@example.test']) {
    assert.equal(serialized.includes(value), false);
  }
});

test('persisted WhatsApp preview omits sender labels, timestamps and message content', () => {
  const payload = {
    sender: 'Synthetic Sender',
    timestampRaw: '2026-12-10 10:00',
    kind: 'message',
    body: 'Synthetic confidential message body'
  };
  const stored = safePreview('personal_whatsapp_export', payload);
  const serialized = JSON.stringify(stored);
  assert.deepEqual(stored, { kind: 'message' });
  for (const value of ['Synthetic Sender', '2026-12-10 10:00', 'Synthetic confidential message body']) {
    assert.equal(serialized.includes(value), false);
  }
});

test('authorised review preview is reconstructed from authenticated ciphertext in memory', () => {
  const payload = {
    name: { displayName: 'Synthetic Private Person' },
    organization: 'Synthetic Confidential Ltd',
    phones: [{ number: '+919999000001' }],
    emails: [{ address: 'private@example.test' }]
  };
  const encrypted = encryptOmniImportPayload(payload, context, key);
  assert.equal(encrypted.envelope.includes(Buffer.from('Synthetic Private Person')), false);
  const decrypted = decryptOmniImportPayload(encrypted.envelope, context, key);
  const responsePreview = reviewPreview('android_contacts_vcf', decrypted);
  assert.equal(responsePreview.displayName, 'Synthetic Private Person');
  assert.equal(responsePreview.organization, 'Synthetic Confidential Ltd');
  assert.equal(responsePreview.phoneCount, 1);
  assert.equal(responsePreview.emailCount, 1);
});

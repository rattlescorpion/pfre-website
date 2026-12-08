import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findImportCandidates,
  normalizeEmailForMatch,
  normalizePhoneForMatch
} from '../lib/omni-import-matching.js';

test('normalizes Indian mobile and landline formats for exact matching', () => {
  assert.equal(normalizePhoneForMatch('+91 98765-43210'), '919876543210');
  assert.equal(normalizePhoneForMatch('09876543210'), '919876543210');
  assert.equal(normalizePhoneForMatch('9876543210'), '919876543210');
  assert.equal(normalizePhoneForMatch('+1 (415) 555-0100'), '14155550100');
  assert.equal(normalizePhoneForMatch('123'), '');
});

test('normalizes valid email addresses and rejects malformed values', () => {
  assert.equal(normalizeEmailForMatch('  USER@Example.COM '), 'user@example.com');
  assert.equal(normalizeEmailForMatch('not-an-email'), '');
});

test('collects exact phone/email candidates without merging or changing canonical contacts', async () => {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('contact_email_addresses')) return { rows: [{ contact_id: 'contact-2', match_key: 'user@example.com' }] };
      if (sql.includes('WITH endpoints')) return { rows: [{ contact_id: 'contact-1', match_key: '919876543210' }] };
      return { rows: [] };
    }
  };
  const [review] = await findImportCandidates(client, 'org-1', 'android_contacts_vcf', [{
    payload: {
      phones: [{ number: '+91 98765 43210' }],
      emails: [{ address: 'USER@example.com' }]
    }
  }]);
  assert.deepEqual(review.candidateContactIds.sort(), ['contact-1', 'contact-2']);
  assert.equal(review.matchSignals.exactPhoneCount, 1);
  assert.equal(review.matchSignals.exactEmailCount, 1);
  assert.equal(review.matchSignals.requiresHumanReview, true);
  assert.equal(calls.length, 2);
});

test('WhatsApp sender-name matches are explicitly weak and require human review', async () => {
  const client = {
    async query(sql) {
      if (sql.includes('FROM contact_names')) return { rows: [{ contact_id: 'contact-3', match_key: 'amit patil' }] };
      return { rows: [] };
    }
  };
  const [review] = await findImportCandidates(client, 'org-1', 'personal_whatsapp_export', [{
    payload: { sender: 'Amit Patil', text: 'private chat content' }
  }]);
  assert.deepEqual(review.candidateContactIds, ['contact-3']);
  assert.equal(review.matchSignals.nameOnlyCandidate, true);
  assert.equal(review.matchSignals.exactPhoneCount, 0);
  assert.equal(review.matchSignals.requiresHumanReview, true);
});

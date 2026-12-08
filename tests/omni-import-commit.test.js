import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanonicalContactFromVCard } from '../lib/omni-import-commit.js';

function fakeClient() {
  const calls = [];
  return {
    calls,
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes('INSERT INTO contacts')) return { rowCount: 1, rows: [{ id: values[1] }] };
      if (sql.includes('SELECT id FROM contact_names')) return { rowCount: 0, rows: [] };
      if (sql.includes('SELECT id FROM contact_phone_numbers')) return { rowCount: 0, rows: [] };
      if (sql.includes('SELECT id FROM contact_email_addresses')) return { rowCount: 0, rows: [] };
      return { rowCount: 1, rows: [] };
    }
  };
}

test('creates a new canonical Contact 360 record from approved VCF data and syncs endpoints', async () => {
  const client = fakeClient();
  const result = await createCanonicalContactFromVCard(client, 'org-1', {
    name: { firstName: 'Amit', lastName: 'Patil', displayName: 'Amit Patil' },
    phones: [{ number: '+91 98765 43210', type: 'cell' }],
    emails: [{ address: 'AMIT@example.com', type: 'work' }],
    organization: 'Example Realty',
    birthday: '1980-01-02',
    notes: 'Imported note'
  });
  assert.match(result.id, /^c-/);
  assert.equal(result.displayName, 'Amit Patil');
  const insert = client.calls.find(call => call.sql.includes('INSERT INTO contacts'));
  assert.ok(insert);
  assert.equal(insert.values[0], 'org-1');
  assert.equal(insert.values[4], 'Amit Patil');
  assert.ok(client.calls.some(call => call.sql.includes('INSERT INTO contact_phone_numbers')));
  assert.ok(client.calls.some(call => call.sql.includes('INSERT INTO contact_email_addresses')));
  assert.ok(client.calls.some(call => call.sql.includes('INSERT INTO contact_timeline_events')));
});

test('refuses unnamed VCF payloads without creating a contact', async () => {
  const client = fakeClient();
  await assert.rejects(
    createCanonicalContactFromVCard(client, 'org-1', { name: { displayName: 'Unnamed contact' } }),
    /NAME_REQUIRED/
  );
  assert.equal(client.calls.some(call => call.sql.includes('INSERT INTO contacts')), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanonicalContactFromVCard, recordOmniSourceIdentity } from '../lib/omni-import-commit.js';

function fakeClient() {
  const calls = [];
  return {
    calls,
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes('INSERT INTO contacts')) return { rowCount: 1, rows: [{ id: values[1] }] };
      if (sql.includes('INSERT INTO omni_source_identities')) return { rowCount: 1, rows: [{ contact_id: values[1] }] };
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
  }, { batchId: 'batch-1', itemId: 'item-1', sourceType: 'android_contacts_vcf', actorUserId: 'user-1' });
  assert.match(result.id, /^c-/);
  assert.equal(result.displayName, 'Amit Patil');
  const insert = client.calls.find(call => call.sql.includes('INSERT INTO contacts'));
  assert.ok(insert);
  assert.equal(insert.values[0], 'org-1');
  assert.equal(insert.values[4], 'Amit Patil');
  assert.ok(client.calls.some(call => call.sql.includes('INSERT INTO contact_phone_numbers')));
  assert.ok(client.calls.some(call => call.sql.includes('INSERT INTO contact_email_addresses')));
  assert.ok(client.calls.some(call => call.sql.includes('INSERT INTO contact_timeline_events')));
  const provenance = client.calls.filter(call => call.sql.includes('INSERT INTO omni_contact_field_provenance'));
  assert.ok(provenance.length >= 6);
  assert.ok(provenance.every(call => call.values[0] === 'org-1' && call.values[4] === 'batch-1' && call.values[5] === 'item-1'));
  assert.ok(provenance.every(call => /^[a-f0-9]{64}$/.test(call.values[6])));
  assert.ok(provenance.every(call => call.sql.includes("'unverified'")));
});

test('refuses unnamed VCF payloads without creating a contact', async () => {
  const client = fakeClient();
  await assert.rejects(
    createCanonicalContactFromVCard(client, 'org-1', { name: { displayName: 'Unnamed contact' } }),
    /NAME_REQUIRED/
  );
  assert.equal(client.calls.some(call => call.sql.includes('INSERT INTO contacts')), false);
});

test('records a tenant-scoped source identity without reassigning an existing identity', async () => {
  const client = fakeClient();
  await recordOmniSourceIdentity(client, {
    organizationId: 'org-1',
    contactId: 'c-existing',
    sourceType: 'android_contacts_vcf',
    itemFingerprint: 'a'.repeat(64),
    batchId: 'batch-1'
  });
  const call = client.calls.find(entry => entry.sql.includes('INSERT INTO omni_source_identities'));
  assert.ok(call);
  assert.match(call.sql, /ON CONFLICT .* DO UPDATE SET last_seen_at=now\(\)/s);
  assert.match(call.sql, /WHERE omni_source_identities\.contact_id = EXCLUDED\.contact_id/);
  assert.match(call.sql, /RETURNING contact_id/);
  assert.deepEqual(call.values, ['org-1', 'c-existing', 'android_contacts_vcf', 'a'.repeat(64), 'batch-1']);
  await assert.rejects(recordOmniSourceIdentity(client, {
    organizationId: 'org-1', contactId: 'c-existing', sourceType: 'android_contacts_vcf',
    itemFingerprint: 'not-a-hash', batchId: 'batch-1'
  }), /OMNI_IMPORT_SOURCE_IDENTITY_INVALID/);
});


test('refuses to commit a source identity already associated with a different contact', async () => {
  const client = fakeClient();
  client.query = async (sql, values = []) => {
    client.calls.push({ sql, values });
    if (sql.includes('INSERT INTO omni_source_identities')) {
      return { rowCount: 0, rows: [] }; // Conflict WHERE clause prevented reassignment.
    }
    return { rowCount: 1, rows: [] };
  };
  await assert.rejects(recordOmniSourceIdentity(client, {
    organizationId: 'org-1',
    contactId: 'c-new-target',
    sourceType: 'android_contacts_vcf',
    itemFingerprint: 'b'.repeat(64),
    batchId: 'batch-2'
  }), /OMNI_IMPORT_SOURCE_IDENTITY_CONFLICT/);
});


test('canonical import helpers fail closed when tenant context is enabled but absent', async () => {
  const previous = process.env.TENANT_RLS_CONTEXT_ENABLED;
  process.env.TENANT_RLS_CONTEXT_ENABLED = 'true';
  const client = fakeClient();

  try {
    await assert.rejects(
      createCanonicalContactFromVCard(client, 'org-1', {
        name: { firstName: 'Amit', displayName: 'Amit Patil' }
      }),
      { message: 'TENANT_DATABASE_CONTEXT_REQUIRED' }
    );
    await assert.rejects(
      recordOmniSourceIdentity(client, {
        organizationId: 'org-1',
        contactId: 'c-existing',
        sourceType: 'android_contacts_vcf',
        itemFingerprint: 'a'.repeat(64),
        batchId: 'batch-1'
      }),
      { message: 'TENANT_DATABASE_CONTEXT_REQUIRED' }
    );
    assert.equal(client.calls.some(call => call.sql.includes('INSERT INTO contacts')), false);
    assert.equal(client.calls.some(call => call.sql.includes('INSERT INTO omni_source_identities')), false);
  } finally {
    if (previous === undefined) delete process.env.TENANT_RLS_CONTEXT_ENABLED;
    else process.env.TENANT_RLS_CONTEXT_ENABLED = previous;
  }
});


test('canonical import writes proceed only on a matching tenant-bound client', async () => {
  const previous = process.env.TENANT_RLS_CONTEXT_ENABLED;
  process.env.TENANT_RLS_CONTEXT_ENABLED = 'true';
  const client = fakeClient();
  const tenantContext = { organizationId: 'org-1', membershipId: 'membership-1' };
  const query = client.query.bind(client);
  client.query = async (sql, values = []) => {
    if (String(sql).includes('current_setting')) {
      client.calls.push({ sql, values });
      return { rows: [{ organization_id: tenantContext.organizationId, membership_id: tenantContext.membershipId }] };
    }
    return query(sql, values);
  };

  try {
    const created = await createCanonicalContactFromVCard(client, 'org-1', {
      name: { firstName: 'Amit', displayName: 'Amit Patil' }
    }, { tenantContext });
    assert.match(created.id, /^c-/);
    assert.equal(client.calls.filter(call => String(call.sql).includes('current_setting')).length, 2);
    assert.ok(client.calls.some(call => call.sql.includes('INSERT INTO contacts')));
  } finally {
    if (previous === undefined) delete process.env.TENANT_RLS_CONTEXT_ENABLED;
    else process.env.TENANT_RLS_CONTEXT_ENABLED = previous;
  }
});

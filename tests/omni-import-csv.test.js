import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGoogleContactsCsv } from '../lib/omni-import-csv.js';

const page = readFileSync(new URL('../omni-import.html', import.meta.url), 'utf8');

test('parses Google Contacts CSV with multiple phones, emails, labels and metadata',()=>{
 const csv=['First Name,Middle Name,Last Name,File As,Organization Name,Labels,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Label,Phone 1 - Value,Phone 2 - Label,Phone 2 - Value,Address 1 - Street,Address 1 - City,Address 1 - Region,Address 1 - Postal Code,Address 1 - Country,Notes,Custom Field 1 - Label,Custom Field 1 - Value',
 'Asha,,Patil,"Patil, Asha",Example Realty,"* myContacts,Owner",Work,ASHA@EXAMPLE.COM,Mobile,+919876543210,WhatsApp,+919876543211,"12, Main Road",Mumbai,Maharashtra,400095,India,"Line one\nLine two",Role,Landlord'].join('\r\n');
 const [contact]=parseGoogleContactsCsv(csv,1200);
 assert.equal(contact.name.displayName,'Patil, Asha');
 assert.equal(contact.phones.length,2);
 assert.equal(contact.emails[0].address,'asha@example.com');
 assert.deepEqual(contact.importMetadata.labels,['* myContacts','Owner']);
 assert.equal(contact.importMetadata.customFields[0].value,'Landlord');
 assert.equal(contact.addresses[0].components[2],'12, Main Road');
 assert.equal(contact.importMetadata.sourceRow,1202);
 assert.equal(contact.notes,'Line one\nLine two');
});

test('rejects non-Google CSV shape and unclosed quoted fields',()=>{
 assert.throws(()=>parseGoogleContactsCsv('name,phone\nAsha,123'),/CSV_GOOGLE_CONTACTS_FORMAT_REQUIRED/);
 assert.throws(()=>parseGoogleContactsCsv('First Name,Phone 1 - Value\n"Asha,123'),/CSV_UNCLOSED_QUOTE/);
});

test('CSV import UI chunks quoted records and keeps the encrypted review workflow',()=>{
 assert.match(page,/value="google_contacts_csv"/);
 assert.match(page,/function splitCsvRecords/);
 assert.match(page,/chunkSize=1200/);
 assert.match(page,/Review every batch before creating contacts/);
});

import { readFileSync as readSource } from 'node:fs';
const handler = readSource(new URL('../lib/omni-import-handler.js', import.meta.url), 'utf8');

test('cross-batch CSV duplicate fingerprints are checked before items can be committed',()=>{
 assert.match(handler,/source_group_hash/);
 assert.match(handler,/previousItems/);
 assert.match(handler,/DUPLICATE_WITHIN_IMPORT/);
 assert.match(handler,/staged\.match_signals\?\.duplicateInImport === true/);
});

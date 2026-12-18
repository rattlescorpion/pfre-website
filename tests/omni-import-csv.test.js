import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGoogleContactsCsv } from '../lib/omni-import-csv.js';

test('parses Google Contacts CSV with multiple phones, emails, labels and metadata',()=>{
 const csv=['First Name,Middle Name,Last Name,File As,Organization Name,Labels,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Label,Phone 1 - Value,Phone 2 - Label,Phone 2 - Value,Address 1 - Street,Address 1 - City,Address 1 - Region,Address 1 - Postal Code,Address 1 - Country,Notes,Custom Field 1 - Label,Custom Field 1 - Value',
 'Asha,,Patil,"Patil, Asha",Example Realty,"* myContacts,Owner",Work,ASHA@EXAMPLE.COM,Mobile,+919876543210,WhatsApp,+919876543211,"12, Main Road",Mumbai,Maharashtra,400095,India,"Line one
Line two",Role,Landlord'].join('\r\n');
 const [contact]=parseGoogleContactsCsv(csv);
 assert.equal(contact.name.displayName,'Patil, Asha');
 assert.equal(contact.phones.length,2);
 assert.equal(contact.emails[0].address,'asha@example.com');
 assert.deepEqual(contact.importMetadata.labels,['* myContacts','Owner']);
 assert.equal(contact.importMetadata.customFields[0].value,'Landlord');
 assert.equal(contact.addresses[0].components[2],'12, Main Road');
 assert.equal(contact.notes,'Line one
Line two');
});

test('rejects non-Google CSV shape and unclosed quoted fields',()=>{
 assert.throws(()=>parseGoogleContactsCsv('name,phone\nAsha,123'),/CSV_GOOGLE_CONTACTS_FORMAT_REQUIRED/);
 assert.throws(()=>parseGoogleContactsCsv('First Name,Phone 1 - Value\n"Asha,123'),/CSV_UNCLOSED_QUOTE/);
});

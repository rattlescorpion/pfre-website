import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVCard, parseWhatsAppText } from '../lib/omni-import-parsers.js';

test('parses a vCard with multiple endpoints and folded lines', () => {
  const input = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'FN:Anita Sharma',
    'N:Sharma;Anita;;;',
    'TEL;TYPE=CELL:+919876543210',
    'TEL;TYPE=WORK,VOICE:+912212345678',
    'EMAIL;TYPE=HOME:ANITA@EXAMPLE.COM',
    'ORG:Example Realty',
    'NOTE:Owner\\, society secretary',
    'END:VCARD'
  ].join('\r\n');
  const [contact] = parseVCard(input);
  assert.equal(contact.name.displayName, 'Anita Sharma');
  assert.equal(contact.name.firstName, 'Anita');
  assert.equal(contact.name.lastName, 'Sharma');
  assert.equal(contact.phones.length, 2);
  assert.equal(contact.phones[0].number, '+919876543210');
  assert.equal(contact.emails[0].address, 'anita@example.com');
  assert.equal(contact.organization, 'Example Realty');
  assert.equal(contact.notes, 'Owner, society secretary');
});

test('unfolds vCard continuation lines and decodes escaped newlines', () => {
  const [contact] = parseVCard('BEGIN:VCARD\nFN:Anita Sharma\nNOTE:First line\\nSecond\n line\nEND:VCARD');
  assert.equal(contact.notes, 'First line\nSecondline');
});

test('parses common Android WhatsApp export headers and multiline messages', () => {
  const messages = parseWhatsAppText([
    '[12/07/26, 9:41 PM] Amit Patil: Hello',
    'Please call me tomorrow.',
    '12/07/2026, 21:42 - Saurav: Sure, I will call.',
    '[12/07/26, 9:43 PM] Messages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them.'
  ].join('\n'));
  assert.equal(messages.length, 3);
  assert.equal(messages[0].sender, 'Amit Patil');
  assert.equal(messages[0].text, 'Hello\nPlease call me tomorrow.');
  assert.equal(messages[1].sender, 'Saurav');
  assert.equal(messages[2].kind, 'system');
});

test('does not invent messages from empty or unrecognised input', () => {
  assert.deepEqual(parseWhatsAppText('not a WhatsApp export'), []);
  assert.deepEqual(parseVCard('not a vCard'), []);
});

/**
 * Safe, in-memory parsers for user-selected contact exports.
 * These functions do not write to the database, merge contacts, or send messages.
 * Callers must encrypt the complete source payload before any persistence.
 */
function unescapeVCard(value) {
  return String(value ?? '')
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function splitEscaped(value, separator) {
  const parts = [];
  let current = '';
  let escaped = false;
  for (const char of String(value ?? '')) {
    if (escaped) {
      current += char;
      escaped = false;
    } else if (char === '\\') {
      current += char;
      escaped = true;
    } else if (char === separator) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts;
}

function unfoldVCardLines(text) {
  const physical = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const logical = [];
  for (const line of physical) {
    if (/^[ \t]/.test(line) && logical.length) logical[logical.length - 1] += line.slice(1);
    else logical.push(line);
  }
  return logical;
}

function parseVCardProperty(line) {
  let colon = -1;
  let escaped = false;
  for (let i = 0; i < line.length; i += 1) {
    if (escaped) escaped = false;
    else if (line[i] === '\\') escaped = true;
    else if (line[i] === ':') { colon = i; break; }
  }
  if (colon < 0) return null;
  const descriptor = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const segments = descriptor.split(';');
  const rawName = segments.shift() || '';
  const name = rawName.includes('.') ? rawName.split('.').pop() : rawName;
  const params = {};
  for (const segment of segments) {
    const index = segment.indexOf('=');
    if (index < 0) params.TYPE = [...(params.TYPE || []), segment.toLowerCase()];
    else {
      const key = segment.slice(0, index).toUpperCase();
      params[key] = [...(params[key] || []), ...segment.slice(index + 1).split(',').map(v => v.toLowerCase())];
    }
  }
  return { name: name.toUpperCase(), params, value };
}

function decodeVCardDate(value) {
  const raw = unescapeVCard(value).trim();
  if (/^\d{8}$/.test(raw)) return raw.slice(0, 4) + '-' + raw.slice(4, 6) + '-' + raw.slice(6, 8);
  return raw;
}

export function parseVCard(text) {
  const lines = unfoldVCardLines(text);
  const cards = [];
  let current = null;
  for (const line of lines) {
    const marker = line.trim().toUpperCase();
    if (marker === 'BEGIN:VCARD') { current = []; continue; }
    if (marker === 'END:VCARD') {
      if (current) cards.push(current);
      current = null;
      continue;
    }
    if (current) {
      const property = parseVCardProperty(line);
      if (property) current.push(property);
    }
  }
  return cards.map(properties => {
    const first = name => properties.filter(p => p.name === name);
    const fn = first('FN')[0]?.value;
    const structured = first('N')[0]?.value || '';
    const nameParts = splitEscaped(structured, ';').map(unescapeVCard);
    const givenName = nameParts[1] || '';
    const familyName = nameParts[0] || '';
    const displayName = unescapeVCard(fn || [givenName, familyName].filter(Boolean).join(' ')).trim();
    const phones = first('TEL').map(p => ({
      number: unescapeVCard(p.value).trim(),
      type: (p.params.TYPE || ['mobile'])[0],
      isWhatsApp: (p.params.TYPE || []).some(t => /whatsapp/i.test(t))
    })).filter(p => p.number);
    const emails = first('EMAIL').map(p => ({
      address: unescapeVCard(p.value).trim().toLowerCase(),
      type: (p.params.TYPE || ['personal'])[0]
    })).filter(p => p.address);
    const organizations = first('ORG').map(p => unescapeVCard(p.value).replace(/;/g, ' ').trim()).filter(Boolean);
    const addresses = first('ADR').map(p => ({
      type: (p.params.TYPE || ['home'])[0],
      components: splitEscaped(p.value, ';').map(unescapeVCard)
    }));
    const notes = first('NOTE').map(p => unescapeVCard(p.value)).filter(Boolean);
    return {
      name: {
        firstName: givenName,
        lastName: familyName,
        displayName: displayName || 'Unnamed contact'
      },
      phones,
      emails,
      organization: organizations[0] || '',
      addresses,
      birthday: first('BDAY')[0] ? decodeVCardDate(first('BDAY')[0].value) : null,
      notes: notes.join('\n')
    };
  }).filter(card => card.name.displayName !== 'Unnamed contact' || card.phones.length || card.emails.length);
}

const WHATSAPP_HEADER = /^\[?(\d{1,4}[\/.-]\d{1,2}[\/.-]\d{1,4},\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)\]?\s*(?:-\s*)?(.*)$/i;

export function parseWhatsAppText(text) {
  const lines = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const messages = [];
  for (const line of lines) {
    const match = line.match(WHATSAPP_HEADER);
    if (match) {
      let remainder = match[2] || '';
      if (remainder.startsWith('- ')) remainder = remainder.slice(2);
      const separator = remainder.indexOf(':');
      const possibleSender = separator > 0 ? remainder.slice(0, separator).trim() : '';
      const hasSender = possibleSender.length > 0 && possibleSender.length <= 120 && !possibleSender.includes('  ');
      messages.push({
        timestampRaw: match[1].trim(),
        sender: hasSender ? possibleSender : null,
        kind: hasSender ? 'message' : 'system',
        text: hasSender ? remainder.slice(separator + 1).trimStart() : remainder.trim()
      });
    } else if (messages.length) {
      messages[messages.length - 1].text += (messages[messages.length - 1].text ? '\n' : '') + line;
    }
  }
  return messages;
}

/**
 * Google Contacts CSV parser. Handles RFC 4180 quoting, embedded commas,
 * escaped quotes and multi-line cells. It keeps source-only fields in the
 * encrypted payload so they remain reviewable without becoming public columns.
 */
function parseRows(text) {
  const input = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.length === 0) quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      if (row.some(value => value.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (quoted) throw new Error('CSV_UNCLOSED_QUOTE');
  row.push(cell);
  if (row.some(value => value.trim() !== '')) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows[0].map(value => value.trim());
  if (!headers.includes('First Name') || !headers.includes('Phone 1 - Value')) {
    throw new Error('CSV_GOOGLE_CONTACTS_FORMAT_REQUIRED');
  }
  return rows.slice(1).map((values, index) => {
    const record = {};
    headers.forEach((header, column) => { record[header] = String(values[column] ?? '').trim(); });
    return { record, index };
  });
}
function dateValue(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const m = raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (m) return m[3] + '-' + m[1].padStart(2,'0') + '-' + m[2].padStart(2,'0');
  return raw;
}
function pairs(record, count, prefix, valueSuffix='Value', labelSuffix='Label') {
  const result = [];
  for (let i = 1; i <= count; i += 1) {
    const value = record[prefix + ' ' + i + ' - ' + valueSuffix] || '';
    if (value) result.push({ label: record[prefix + ' ' + i + ' - ' + labelSuffix] || '', value });
  }
  return result;
}
function parseRecord(record) {
  const first = record['First Name'] || '';
  const middle = record['Middle Name'] || '';
  const last = record['Last Name'] || '';
  const organization = record['Organization Name'] || '';
  const displayName = record['File As'] || [record['Name Prefix'], first, middle, last, record['Name Suffix']].filter(Boolean).join(' ').trim() || organization || 'Unnamed contact';
  const phones = pairs(record, 9, 'Phone').map(item => ({
    number: item.value,
    type: item.label || 'mobile',
    isWhatsApp: /whatsapp/i.test(item.label)
  }));
  const emails = pairs(record, 4, 'E-mail').map(item => ({
    address: item.value.toLowerCase(),
    type: item.label || 'personal'
  }));
  const addresses = [];
  for (let i = 1; i <= 3; i += 1) {
    const get = key => record['Address ' + i + ' - ' + key] || '';
    if (['Formatted','Street','City','Region','Postal Code','Country','Extended Address'].some(k => get(k))) {
      addresses.push({
        type: get('Label') || 'other',
        formatted: get('Formatted'),
        components: [get('PO Box'), get('Extended Address'), get('Street'), get('City'), get('Region'), get('Postal Code'), get('Country')],
        poBox: get('PO Box')
      });
    }
  }
  const relations = pairs(record, 8, 'Relation');
  const websites = pairs(record, 2, 'Website');
  const events = pairs(record, 2, 'Event');
  const customFields = pairs(record, 4, 'Custom Field');
  const labels = (record['Labels'] || '').split(/[;,]/).map(v => v.trim()).filter(Boolean);
  return {
    name: { firstName: [first, middle].filter(Boolean).join(' '), middleName: middle, lastName: last,
      prefix: record['Name Prefix'] || '', suffix: record['Name Suffix'] || '',
      phoneticFirstName: record['Phonetic First Name'] || '', phoneticMiddleName: record['Phonetic Middle Name'] || '',
      phoneticLastName: record['Phonetic Last Name'] || '', nickname: record['Nickname'] || '', displayName },
    phones, emails, organization,
    organizationTitle: record['Organization Title'] || '',
    organizationDepartment: record['Organization Department'] || '',
    addresses, birthday: dateValue(record['Birthday']), notes: record['Notes'] || '',
    importMetadata: { sourceFormat: 'google_contacts_csv', labels, relations, websites, events, customFields,
      photoReferencePresent: Boolean(record['Photo']), sourceRow: record.__rowNumber || null }
  };
}
export function parseGoogleContactsCsv(text, rowOffset = 0) {
  return parseRows(text).map(({record,index}) => {
    record.__rowNumber = index + 2 + rowOffset;
    return parseRecord(record);
  }).filter(item => item.name.displayName !== 'Unnamed contact' || item.phones.length || item.emails.length);
}

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

export function isValidContactId(value) {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

export function quoteIdentifier(value) {
  return '"' + String(value).replace(/"/g, '""') + '"';
}

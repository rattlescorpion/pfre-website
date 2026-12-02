export function validateIdentityDocumentCreate(body) {
  const text = (value, max = 255) => typeof value === 'string' ? value.trim().slice(0, max) : '';
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'A valid document object is required.';
  if (!text(body.contactId, 64)) return 'A valid contact ID is required.';
  if (!/^[a-z0-9_-]{2,40}$/i.test(text(body.documentTypeCode, 40))) return 'A valid document type is required.';
  if (typeof body.documentNumber !== 'string' || !body.documentNumber.trim() || body.documentNumber.length > 512) {
    return 'A valid identity document number is required.';
  }
  if (body.nameAsPrinted !== undefined && typeof body.nameAsPrinted !== 'string') return 'Name as printed must be text.';
  if (body.issuingAuthority !== undefined && typeof body.issuingAuthority !== 'string') return 'Issuing authority must be text.';
  for (const field of ['issueDate', 'expiryDate']) {
    if (body[field] !== undefined && body[field] !== null && body[field] !== '' &&
        (typeof body[field] !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(body[field]))) {
      return `${field} must use YYYY-MM-DD format.`;
    }
  }
  if (body.issueDate && body.expiryDate && body.expiryDate < body.issueDate) return 'Expiry date cannot be earlier than issue date.';
  return null;
}

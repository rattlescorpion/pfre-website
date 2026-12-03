const sensitiveKeys = new Set([
  'pan', 'pannumber', 'aadhaar', 'aadhaarnumber', 'aadhar', 'aadharnumber',
  'passport', 'passportnumber', 'voterid', 'epic', 'epicnumber',
  'drivinglicence', 'drivinglicencenumber', 'drivinglicense', 'drivinglicensenumber',
  'identitynumber'
]);

export function hasUnencryptedIdentityNumber(value) {
  if (Array.isArray(value)) return value.some(hasUnencryptedIdentityNumber);
  if (!value || typeof value !== 'object') return false;
  const sensitiveKeys = new Set([
    'pan', 'pannumber', 'aadhaar', 'aadhaarnumber', 'aadhar', 'aadharnumber',
    'passport', 'passportnumber', 'voterid', 'epic', 'epicnumber',
    'drivinglicence', 'drivinglicencenumber', 'drivinglicense', 'drivinglicensenumber',
    'identitynumber'
  ]);
  return Object.entries(value).some(([key, item]) => {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (sensitiveKeys.has(normalizedKey) && item !== undefined && item !== null && String(item).trim() !== '') {
      return true;
    }
    return hasUnencryptedIdentityNumber(item);
  });
}

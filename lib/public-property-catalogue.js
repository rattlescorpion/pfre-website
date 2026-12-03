import bundledProperties from '../data/properties.json' with { type: 'json' };

export function readBundledPublicCatalogue(limit = 100) {
  if (!Array.isArray(bundledProperties)) {
    throw new Error('The bundled public property catalogue must be an array.');
  }

  return bundledProperties
    .filter(property => property && property.isDeleted !== true)
    .slice(0, limit)
    .map(property => ({ ...property }));
}

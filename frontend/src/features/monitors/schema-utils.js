import { clone } from '@/utils/clone';
export const humanize = (key) => String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export const isSecretPath = (path, patterns = []) => {
  const norm = path.replace(/\.\d+(?=\.|$)/g, '.*');
  return patterns.includes(norm);
};

const isObj = (s) => s && (s.type === 'object' || s.properties);
export const isRecord = (s) => isObj(s) && !s.properties && typeof s.additionalProperties === 'object';

// anyOf of objects discriminated by a const "type" property
export const discriminated = (s) => s.anyOf?.length > 1 && s.anyOf.every((v) => v.properties?.type?.const !== undefined);

// anyOf with only primitives: collapse to the first variant, or free text if the primitive kinds differ
export const primitiveUnion = (s) => {
  if (!s.anyOf || discriminated(s)) return null;
  const kinds = new Set(s.anyOf.map((v) => v.type));
  return kinds.size === 1 ? s.anyOf[0] : { type: 'mixed' };
};

export function defaultsFor(schema) {
  if (!schema) return undefined;
  if (schema.default !== undefined) return clone(schema.default);
  if (discriminated(schema)) return defaultsFor(schema.anyOf[0]);
  if (isObj(schema) && schema.properties) {
    const out = {};
    for (const [k, p] of Object.entries(schema.properties)) {
      const v = (schema.required || []).includes(k) || p.default !== undefined ? defaultsFor(p) : undefined;
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (schema.type === 'array') return [];
  if (schema.type === 'string') return schema.const ?? '';
  return undefined;
}

export const coerceMixed = (v) => (v === 'true' ? true : v === 'false' ? false : v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v);

export const stripEmpty = (value) => {
  if (Array.isArray(value)) return value.map(stripEmpty);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== '' && v !== undefined && v !== null).map(([k, v]) => [k, stripEmpty(v)]));
  }
  return value;
};

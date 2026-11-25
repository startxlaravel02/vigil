const { z } = require('zod');
const { assertionSchema } = require('./assertions');

const httpUrl = z.string().url().max(2000).refine((u) => /^https?:\/\//i.test(u), 'Must start with http:// or https://');
const wsUrl = z.string().url().max(2000).refine((u) => /^wss?:\/\//i.test(u), 'Must start with ws:// or wss://');
const host = z.string().trim().min(1).max(255).regex(/^[A-Za-z0-9._:-]+$/, 'Invalid host');
const port = z.coerce.number().int().min(1).max(65535);
const headers = z.record(z.string().max(2000)).default({});
const statusPatterns = z.array(z.string().max(20)).max(20).default(['200-399']);

const authSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({ type: z.literal('basic'), username: z.string().max(200), password: z.string().max(500) }),
  z.object({ type: z.literal('bearer'), token: z.string().max(4000) }),
  z.object({ type: z.literal('apikey'), headerName: z.string().max(100).default('X-API-Key'), value: z.string().max(2000), in: z.enum(['header', 'query']).default('header') }),
]).default({ type: 'none' });

const httpRequestFields = {
  method: z.enum(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']).default('GET'),
  headers,
  body: z.string().max(100000).optional(),
  auth: authSchema,
  expectedStatus: statusPatterns,
  assertions: z.array(assertionSchema).max(30).default([]),
};

// Secret field paths per auth shape; a path that does not exist in a config is simply ignored
const authSecrets = (prefix = 'auth') => [`${prefix}.password`, `${prefix}.token`, `${prefix}.value`];

function applyAuth(auth, headersOut, url) {
  if (!auth || auth.type === 'none') return url;
  if (auth.type === 'basic') headersOut.authorization = `Basic ${Buffer.from(`${auth.username}:${auth.password}`).toString('base64')}`;
  if (auth.type === 'bearer') headersOut.authorization = `Bearer ${auth.token}`;
  if (auth.type === 'apikey') {
    if (auth.in === 'query') {
      const u = new URL(url);
      u.searchParams.set(auth.headerName, auth.value);
      return u.toString();
    }
    headersOut[auth.headerName.toLowerCase()] = auth.value;
  }
  return url;
}

const interpolate = (text, vars) => (typeof text === 'string' ? text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m)) : text);

const lowerKeys = (obj) => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k.toLowerCase(), v]));

module.exports = { z, httpUrl, wsUrl, host, port, headers, statusPatterns, authSchema, httpRequestFields, authSecrets, applyAuth, interpolate, lowerKeys };

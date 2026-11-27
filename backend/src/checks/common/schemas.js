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
  // Logs in once (username/password), reuses the token/cookie it gets back until a check gets a 401
  z.object({
    type: z.literal('login'),
    loginUrl: httpUrl,
    method: z.enum(['POST', 'GET']).default('POST'),
    usernameField: z.string().max(60).default('username'),
    passwordField: z.string().max(60).default('password'),
    username: z.string().max(200),
    password: z.string().max(500),
    extraFields: z.record(z.string().max(500)).default({}),
    tokenPath: z.string().max(300).default('$.token'),
    injectAs: z.enum(['bearer_header', 'custom_header', 'cookie']).default('bearer_header'),
    headerName: z.string().max(100).default('Authorization'),
  }),
  // OAuth2-style refresh token: trades a long-lived refresh token for a short-lived access token,
  // and only asks again once that access token's expiry has passed
  z.object({
    type: z.literal('oauth2_refresh'),
    tokenUrl: httpUrl,
    refreshToken: z.string().max(4000),
    clientId: z.string().max(300).optional(),
    clientSecret: z.string().max(500).optional(),
    accessTokenPath: z.string().max(300).default('$.access_token'),
    refreshTokenPath: z.string().max(300).default('$.refresh_token'),
    expiresInPath: z.string().max(300).default('$.expires_in'),
    injectAs: z.enum(['bearer_header', 'custom_header']).default('bearer_header'),
    headerName: z.string().max(100).default('Authorization'),
  }),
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
const authSecrets = (prefix = 'auth') => [`${prefix}.password`, `${prefix}.token`, `${prefix}.value`, `${prefix}.refreshToken`, `${prefix}.clientSecret`];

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

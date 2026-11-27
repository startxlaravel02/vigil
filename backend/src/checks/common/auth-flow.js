// Dynamic auth for the website/file-upload checkers: a one-time login or an OAuth2 refresh-token
// trade gets a token/cookie that's cached per-monitor (see runner.service.js's authCache) and
// reused until it expires or a request comes back 401.
const { JSONPath } = require('jsonpath-plus');
const { request } = require('./http-client');
const { parseJson } = require('./assertions');
const { applyAuth } = require('./schemas');

const DYNAMIC = new Set(['login', 'oauth2_refresh']);

function extract(json, path) {
  if (json === undefined || json === null) return undefined;
  const v = JSONPath({ path, json, wrap: true })[0];
  return v === undefined || v === null ? undefined : v;
}

// Surfaces *why* a login/refresh failed instead of just the status code — most APIs (Laravel's
// validation errors especially) put the actual reason in the body, which otherwise gets thrown away.
function bodySnippet(body) {
  const json = parseJson(body);
  if (json && typeof json === 'object') {
    if (json.errors) return `: ${JSON.stringify(json.errors)}`;
    if (json.message) return `: ${json.message}`;
  }
  const text = body?.toString('utf8').trim();
  return text ? `: ${text.slice(0, 300)}` : '';
}

function inject(auth, token, headersOut) {
  if (auth.injectAs === 'cookie') headersOut.cookie = token;
  else headersOut[(auth.headerName || 'Authorization').toLowerCase()] = auth.injectAs === 'custom_header' ? token : `Bearer ${token}`;
}

async function doLogin(auth, timeoutMs, allowPrivate) {
  const payload = { [auth.usernameField]: auth.username, [auth.passwordField]: auth.password, ...auth.extraFields };
  const res = await request({
    url: auth.loginUrl, method: auth.method, timeoutMs, allowPrivate,
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: auth.method === 'GET' ? undefined : JSON.stringify(payload),
  });
  if (res.status < 200 || res.status >= 300) throw new Error(`Login failed with status ${res.status}${bodySnippet(res.body)}`);
  if (auth.injectAs === 'cookie') {
    const setCookie = res.headers['set-cookie'];
    if (!setCookie) throw new Error('Login response had no Set-Cookie header');
    const jar = (Array.isArray(setCookie) ? setCookie : [setCookie]).map((c) => c.split(';')[0]).join('; ');
    return { token: jar, expiresAt: null };
  }
  const token = extract(parseJson(res.body), auth.tokenPath);
  if (!token) throw new Error(`Login response has no token at ${auth.tokenPath}`);
  return { token: String(token), expiresAt: null };
}

async function doRefresh(auth, timeoutMs, allowPrivate) {
  const params = new URLSearchParams({
    grant_type: 'refresh_token', refresh_token: auth.refreshToken,
    ...(auth.clientId ? { client_id: auth.clientId } : {}), ...(auth.clientSecret ? { client_secret: auth.clientSecret } : {}),
  });
  const res = await request({
    url: auth.tokenUrl, method: 'POST', timeoutMs, allowPrivate,
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: params.toString(),
  });
  if (res.status < 200 || res.status >= 300) throw new Error(`Token refresh failed with status ${res.status}${bodySnippet(res.body)}`);
  const json = parseJson(res.body);
  const token = extract(json, auth.accessTokenPath);
  if (!token) throw new Error(`Refresh response has no access token at ${auth.accessTokenPath}`);
  const expiresIn = extract(json, auth.expiresInPath);
  const rotatedRefresh = extract(json, auth.refreshTokenPath);
  return {
    token: String(token),
    // Refresh a little early (15s) so a check right at the boundary doesn't get caught mid-expiry
    expiresAt: expiresIn ? Date.now() + Number(expiresIn) * 1000 - 15000 : null,
    refreshToken: rotatedRefresh ? String(rotatedRefresh) : auth.refreshToken,
  };
}

async function obtain(auth, timeoutMs, allowPrivate) {
  return auth.type === 'login' ? doLogin(auth, timeoutMs, allowPrivate) : doRefresh(auth, timeoutMs, allowPrivate);
}

function expired(cached) {
  return !cached || (cached.expiresAt && cached.expiresAt < Date.now());
}

// Resolves auth for one request. Static types (none/basic/bearer/apikey) just delegate to applyAuth.
// Dynamic types reuse a cached token when it's still valid, otherwise log in / refresh and cache the
// result. The actual fetch is wrapped in ctx.authCache.inFlight so that if several checks for the
// same monitor (e.g. two locations) need a fresh token at the same moment, only one login/refresh
// happens — the rest await that same call instead of racing it and stomping on each other's token.
async function resolveAuth(auth, ctx, headersOut, url) {
  if (!auth || !DYNAMIC.has(auth.type)) return applyAuth(auth, headersOut, url);
  let cached = ctx.authCache.get();
  if (expired(cached)) {
    cached = await ctx.authCache.inFlight(async () => {
      const latest = ctx.authCache.get();
      if (!expired(latest)) return latest; // someone else already refreshed while we were waiting
      const fresh = await obtain(auth.type === 'oauth2_refresh' && latest?.refreshToken ? { ...auth, refreshToken: latest.refreshToken } : auth, ctx.timeoutMs, ctx.allowPrivate);
      ctx.authCache.set(fresh);
      return fresh;
    });
  }
  inject(auth, cached.token, headersOut);
  return url;
}

// Called after a 401: forces a fresh login/refresh and re-injects, so the caller can retry once.
// Returns false for static auth types, where retrying the same credentials can't help.
async function reauth(auth, ctx, headersOut) {
  if (!auth || !DYNAMIC.has(auth.type)) return false;
  const cached = await ctx.authCache.inFlight(async () => {
    const fresh = await obtain(auth, ctx.timeoutMs, ctx.allowPrivate);
    ctx.authCache.set(fresh);
    return fresh;
  });
  inject(auth, cached.token, headersOut);
  return true;
}

module.exports = { resolveAuth, reauth };

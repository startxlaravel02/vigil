const { z, httpUrl, headers, statusPatterns, authSchema, authSecrets, lowerKeys } = require('../common/schemas');
const { resolveAuth, reauth } = require('../common/auth-flow');
const { request } = require('../common/http-client');
const { matchesStatus } = require('../common/assertions');
const { pass, fail, failFromError } = require('../common/result');

const schema = z.object({
  url: httpUrl,
  method: z.enum(['GET', 'HEAD', 'POST']).default('GET'),
  headers,
  followRedirects: z.boolean().default(true),
  expectedStatus: statusPatterns,
  bodyContains: z.string().trim().min(1).max(500).optional(),
  bodyNotContains: z.string().trim().min(1).max(500).optional(),
  ignoreTlsErrors: z.boolean().default(false),
  auth: authSchema,
});

async function run(config, ctx) {
  try {
    const hdrs = lowerKeys(config.headers);
    const url = await resolveAuth(config.auth, ctx, hdrs, config.url);
    const opts = {
      url, method: config.method, headers: hdrs, followRedirects: config.followRedirects, timeoutMs: ctx.timeoutMs,
      allowPrivate: ctx.allowPrivate, rejectUnauthorized: !config.ignoreTlsErrors,
    };
    let res = await request(opts);
    if (res.status === 401 && (await reauth(config.auth, ctx, hdrs))) res = await request(opts);
    const t = res.timings;
    const base = {
      statusCode: res.status, responseMs: t.total,
      metrics: { total: t.total, dns: t.dns, connect: t.connect, tls: t.tls, ttfb: t.ttfb, sizeBytes: res.size },
      details: { finalUrl: res.finalUrl, redirects: res.redirects, ip: res.remoteAddress, timings: t },
    };
    if (!matchesStatus(res.status, config.expectedStatus)) return fail(`Unexpected status ${res.status} (expected ${config.expectedStatus.join(', ')})`, { ...base, reason: 'status' });
    if ((config.bodyContains || config.bodyNotContains) && config.method !== 'HEAD') {
      const text = res.body.toString('utf8').toLowerCase();
      if (config.bodyContains && !text.includes(config.bodyContains.toLowerCase())) return fail(`Expected text "${config.bodyContains}" not found on the page`, { ...base, reason: 'content' });
      if (config.bodyNotContains && text.includes(config.bodyNotContains.toLowerCase())) return fail(`Forbidden text "${config.bodyNotContains}" found on the page`, { ...base, reason: 'content' });
    }
    return pass({ ...base, message: `HTTP ${res.status} in ${t.total} ms` });
  } catch (err) {
    return failFromError(err);
  }
}

module.exports = {
  type: 'website', kind: 'pull', group: 'Websites and APIs', label: 'Website', schema, run,
  secrets: authSecrets(), defaults: { intervalSec: 60, timeoutMs: 10000 },
  // url renders above the tabs; every other field must be listed in exactly one tab
  uiTabs: [
    { label: 'Content Checks', fields: ['bodyContains', 'bodyNotContains'] },
    { label: 'HTTP Configuration', fields: ['method', 'headers', 'followRedirects', 'expectedStatus', 'auth', 'ignoreTlsErrors'] },
  ],
};

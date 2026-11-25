const { z, httpUrl, httpRequestFields, authSecrets } = require('../common/schemas');
const { runRestStep } = require('../common/rest-step');
const { request } = require('../common/http-client');
const { pass, fail, failFromError, round } = require('../common/result');
const { parseJson } = require('../common/assertions');

const extractSchema = z.object({ name: z.string().regex(/^\w+$/).max(40), source: z.enum(['jsonpath', 'header', 'regex', 'status']), expression: z.string().max(500) });
const step = z.object({ name: z.string().min(1).max(80), url: httpUrl, ...httpRequestFields, extract: z.array(extractSchema).max(10).default([]) });

const schema = z.object({
  oauth2: z.object({
    tokenUrl: httpUrl, clientId: z.string().max(300), clientSecret: z.string().max(500), scope: z.string().max(300).optional(),
  }).optional(),
  steps: z.array(step).min(1).max(15),
});

async function fetchToken(oauth, ctx) {
  const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: oauth.clientId, client_secret: oauth.clientSecret });
  if (oauth.scope) body.set('scope', oauth.scope);
  const res = await request({
    url: oauth.tokenUrl, method: 'POST', body: body.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' },
    timeoutMs: ctx.timeoutMs, allowPrivate: ctx.allowPrivate,
  });
  const json = parseJson(res.body);
  if (res.status >= 400 || !json?.access_token) throw new Error(`OAuth2 token request failed with status ${res.status}`);
  return json.access_token;
}

async function run(config, ctx) {
  const started = Date.now();
  const vars = {};
  const steps = [];
  const metrics = {};
  try {
    if (config.oauth2) vars.oauthToken = await fetchToken(config.oauth2, ctx);
  } catch (err) {
    return failFromError(err, { message: `OAuth2 step failed: ${err.message}` });
  }
  for (const [i, s] of config.steps.entries()) {
    try {
      const out = await runRestStep(s, vars, ctx);
      Object.assign(vars, out.vars);
      const ms = out.res.timings.total;
      metrics[`step${i + 1}Ms`] = ms;
      steps.push({ name: s.name, ok: !out.failures.length, ms, statusCode: out.res.status, message: out.failures.join('; ') || 'OK', assertions: out.assertionResults });
      if (out.failures.length) {
        return fail(`Step ${i + 1} "${s.name}" failed: ${out.failures.join('; ')}`, {
          statusCode: out.res.status, responseMs: round(Date.now() - started), metrics, reason: out.reason, details: { steps },
        });
      }
    } catch (err) {
      steps.push({ name: s.name, ok: false, message: err.message });
      return failFromError(err, { message: `Step ${i + 1} "${s.name}" failed: ${err.message}`, responseMs: round(Date.now() - started), metrics, details: { steps } });
    }
  }
  const total = round(Date.now() - started);
  return pass({ responseMs: total, metrics: { ...metrics, total }, message: `${steps.length} step(s) passed in ${total} ms`, details: { steps } });
}

module.exports = {
  type: 'rest_transaction', kind: 'pull', group: 'Websites and APIs', label: 'REST transaction', schema, run,
  secrets: ['oauth2.clientSecret', ...config0()], defaults: { intervalSec: 300, timeoutMs: 20000 },
};

function config0() {
  return Array.from({ length: 15 }, (_, i) => authSecrets(`steps.${i}.auth`)).flat();
}

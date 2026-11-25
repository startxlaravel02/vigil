const { z, httpUrl, httpRequestFields, authSecrets } = require('../common/schemas');
const { runRestStep } = require('../common/rest-step');
const { pass, fail, failFromError } = require('../common/result');

const schema = z.object({ url: httpUrl, ...httpRequestFields, maxResponseMs: z.number().int().min(1).max(120000).optional() });

async function run(config, ctx) {
  try {
    const { res, assertionResults, failures, reason } = await runRestStep({ ...config, expectedStatus: config.expectedStatus.length ? config.expectedStatus : ['200-299'] }, {}, ctx);
    const t = res.timings;
    const fields = {
      statusCode: res.status, responseMs: t.total,
      metrics: { total: t.total, ttfb: t.ttfb, sizeBytes: res.size, assertionsFailed: assertionResults.filter((a) => !a.ok).length },
      details: { assertions: assertionResults, timings: t, responsePreview: res.body.toString('utf8').slice(0, 500) },
    };
    return failures.length ? fail(failures.join('; '), { ...fields, reason }) : pass({ ...fields, message: `HTTP ${res.status}, ${assertionResults.length} assertion(s) passed` });
  } catch (err) {
    return failFromError(err);
  }
}

module.exports = {
  type: 'rest_api', kind: 'pull', group: 'Websites and APIs', label: 'REST API', schema, run,
  secrets: authSecrets(), defaults: { intervalSec: 60, timeoutMs: 15000 },
};

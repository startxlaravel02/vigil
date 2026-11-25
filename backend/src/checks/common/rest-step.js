const { request } = require('./http-client');
const { evaluate, failedSummary, matchesStatus, parseJson } = require('./assertions');
const { applyAuth, interpolate, lowerKeys } = require('./schemas');
const { JSONPath } = require('jsonpath-plus');

function buildRequest(step, vars) {
  const headers = lowerKeys(Object.fromEntries(Object.entries(step.headers || {}).map(([k, v]) => [k, interpolate(v, vars)])));
  const body = step.body == null ? undefined : interpolate(step.body, vars);
  if (body && !headers['content-type']) headers['content-type'] = /^\s*[{[]/.test(body) ? 'application/json' : 'text/plain';
  const url = applyAuth(step.auth, headers, interpolate(step.url, vars));
  return { url, headers, body };
}

function extractVariables(extract = [], res) {
  const out = {};
  for (const e of extract) {
    if (e.source === 'jsonpath') {
      const hit = JSONPath({ path: e.expression, json: res.json ?? {}, wrap: true })[0];
      if (hit !== undefined) out[e.name] = typeof hit === 'object' ? JSON.stringify(hit) : hit;
    } else if (e.source === 'header') {
      out[e.name] = res.headers[e.expression.toLowerCase()];
    } else if (e.source === 'regex') {
      const m = new RegExp(e.expression).exec(res.body.toString('utf8'));
      if (m) out[e.name] = m[1] ?? m[0];
    } else if (e.source === 'status') {
      out[e.name] = res.status;
    }
  }
  return out;
}

// Runs one REST call with status and assertion checks. Never throws on a failed expectation, only on transport errors.
async function runRestStep(step, vars, ctx) {
  const req = buildRequest(step, vars);
  const res = await request({
    ...req, method: step.method || 'GET', timeoutMs: step.timeoutMs || ctx.timeoutMs,
    followRedirects: step.followRedirects ?? true, allowPrivate: ctx.allowPrivate,
  });
  if (/json/i.test(res.headers['content-type'] || '')) res.json = parseJson(res.body);
  const failures = [];
  if (!matchesStatus(res.status, step.expectedStatus || ['200-299'])) failures.push(`unexpected status ${res.status}`);
  const assertionResults = evaluate(step.assertions, res);
  const failed = failedSummary(assertionResults);
  if (failed) failures.push(`assertion failed: ${failed}`);
  if (step.maxResponseMs && res.timings.total > step.maxResponseMs) failures.push(`response took ${res.timings.total} ms (limit ${step.maxResponseMs} ms)`);
  const reason = failures.length ? (/status/.test(failures[0]) ? 'status' : /assertion/.test(failures[0]) ? 'assertion' : 'timeout') : null;
  return { res, assertionResults, failures, reason, vars: extractVariables(step.extract, res) };
}

module.exports = { runRestStep, buildRequest, extractVariables };

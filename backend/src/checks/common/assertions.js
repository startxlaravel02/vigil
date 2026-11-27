const { z } = require('zod');
const { JSONPath } = require('jsonpath-plus');
const xpath = require('xpath');
const { DOMParser } = require('@xmldom/xmldom');

const OPERATORS = ['equals', 'not_equals', 'contains', 'not_contains', 'gt', 'gte', 'lt', 'lte', 'exists', 'not_exists', 'matches'];

const assertionSchema = z.object({
  source: z.enum(['status', 'header', 'body', 'jsonpath', 'xpath', 'regex', 'response_time']),
  property: z.string().max(500).optional(),
  operator: z.enum(OPERATORS),
  value: z.union([z.string().max(2000), z.number(), z.boolean()]).optional(),
});

function parseJson(buffer) {
  try { return JSON.parse(buffer.toString('utf8')); } catch { return undefined; }
}

// Surfaces *why* a request was rejected instead of just the status code — most APIs (Laravel's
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

function pick(a, res) {
  const text = res.body.toString('utf8');
  switch (a.source) {
    case 'status': return res.status;
    case 'response_time': return res.timings.total;
    case 'header': return res.headers[String(a.property).toLowerCase()];
    case 'body': return text;
    case 'jsonpath': {
      const json = res.json !== undefined ? res.json : parseJson(res.body);
      if (json === undefined) return undefined;
      const hits = JSONPath({ path: a.property, json, wrap: true });
      return hits.length === 0 ? undefined : hits.length === 1 ? hits[0] : hits;
    }
    case 'xpath': {
      const doc = new DOMParser({ errorHandler: () => {} }).parseFromString(text, 'text/xml');
      const out = xpath.select(a.property, doc);
      if (Array.isArray(out)) return out.length ? out.map((n) => n.textContent ?? n.nodeValue).join(',') : undefined;
      return out;
    }
    case 'regex': {
      const m = new RegExp(a.property).exec(text);
      return m ? (m[1] ?? m[0]) : undefined;
    }
    default: return undefined;
  }
}

function compare(op, actual, expected) {
  const num = (v) => (typeof v === 'number' ? v : Number(v));
  const str = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
  switch (op) {
    case 'exists': return actual !== undefined && actual !== null;
    case 'not_exists': return actual === undefined || actual === null;
    case 'equals': return actual !== undefined && String(actual) === String(expected);
    case 'not_equals': return String(actual) !== String(expected);
    case 'contains': return actual !== undefined && str(actual).includes(String(expected));
    case 'not_contains': return actual === undefined || !str(actual).includes(String(expected));
    case 'gt': return num(actual) > num(expected);
    case 'gte': return num(actual) >= num(expected);
    case 'lt': return num(actual) < num(expected);
    case 'lte': return num(actual) <= num(expected);
    case 'matches': return actual !== undefined && new RegExp(String(expected)).test(str(actual));
    default: return false;
  }
}

function label(a) {
  const target = a.property ? `${a.source} ${a.property}` : a.source;
  return `${target} ${a.operator.replace('_', ' ')}${a.value !== undefined ? ` ${a.value}` : ''}`;
}

function evaluate(assertions = [], res) {
  return assertions.map((a) => {
    try {
      const actual = pick(a, res);
      return { ok: compare(a.operator, actual, a.value), label: label(a), actual: typeof actual === 'string' ? actual.slice(0, 200) : actual };
    } catch (err) {
      return { ok: false, label: label(a), actual: `error: ${err.message}` };
    }
  });
}

const failedSummary = (results) => results.filter((r) => !r.ok).map((r) => `${r.label} (got ${JSON.stringify(r.actual)})`).join('; ');

function matchesStatus(status, patterns = ['200-399']) {
  return patterns.some((p) => {
    const s = String(p).trim().toLowerCase();
    if (/^\dxx$/.test(s)) return Math.floor(status / 100) === Number(s[0]);
    const range = /^(\d{3})-(\d{3})$/.exec(s);
    if (range) return status >= Number(range[1]) && status <= Number(range[2]);
    return status === Number(s);
  });
}

module.exports = { assertionSchema, evaluate, failedSummary, matchesStatus, parseJson, bodySnippet, OPERATORS };

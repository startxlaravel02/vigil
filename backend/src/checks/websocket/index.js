const WebSocket = require('ws');
const { performance } = require('perf_hooks');
const { z, wsUrl, headers } = require('../common/schemas');
const { createLookup } = require('../../common/ssrf-guard');
const { pass, failFromError, round, TimeoutError } = require('../common/result');
const { JSONPath } = require('jsonpath-plus');

const replyRule = z.object({
  mode: z.enum(['non_empty', 'contains', 'regex', 'jsonpath_exists']).default('non_empty'),
  value: z.string().max(500).optional(),
});

const schema = z.object({
  url: wsUrl, headers, message: z.string().max(10000).default(''), expectReply: replyRule.default({ mode: 'non_empty' }),
});

function matchesReply(rule, text) {
  switch (rule.mode) {
    case 'contains': return text.includes(rule.value ?? '');
    case 'regex': return new RegExp(rule.value ?? '').test(text);
    case 'jsonpath_exists': {
      try { return JSONPath({ path: rule.value, json: JSON.parse(text), wrap: true }).length > 0; } catch { return false; }
    }
    default: return text.trim().length > 0;
  }
}

// Connects, optionally sends a message and resolves with the first reply that satisfies the rule
function exchange({ url, headers: hdrs = {}, message, rule, timeoutMs, allowPrivate }) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    let openedAt = null;
    const ws = new WebSocket(url, { headers: hdrs, lookup: createLookup({ allowPrivate }), handshakeTimeout: timeoutMs });
    const timer = setTimeout(() => { ws.terminate(); reject(new TimeoutError(timeoutMs, openedAt ? 'waiting for a reply' : 'connecting')); }, timeoutMs);
    const finish = (fn, v) => { clearTimeout(timer); ws.terminate(); fn(v); };
    ws.on('open', () => {
      openedAt = performance.now();
      if (message) ws.send(message);
    });
    ws.on('message', (data) => {
      const text = data.toString();
      if (matchesReply(rule, text)) finish(resolve, { text, connectMs: round(openedAt - started), replyMs: round(performance.now() - openedAt) });
    });
    ws.on('error', (err) => finish(reject, err));
    ws.on('close', () => { clearTimeout(timer); reject(new Error('Connection closed before a matching reply arrived')); });
  });
}

async function run(config, ctx) {
  try {
    const r = await exchange({ url: config.url, headers: config.headers, message: config.message, rule: config.expectReply, timeoutMs: ctx.timeoutMs, allowPrivate: ctx.allowPrivate });
    return pass({
      responseMs: round(r.connectMs + r.replyMs), metrics: { connect: r.connectMs, reply: r.replyMs },
      message: `Connected in ${r.connectMs} ms, reply in ${r.replyMs} ms`, details: { reply: r.text.slice(0, 500) },
    });
  } catch (err) {
    return failFromError(err, { reason: /Timed out|exceeded/.test(err.message) ? 'timeout' : /closed|rule/i.test(err.message) ? 'assertion' : undefined });
  }
}

module.exports = {
  type: 'websocket', kind: 'pull', group: 'Websites and APIs', label: 'WebSocket', schema, run,
  secrets: [], defaults: { intervalSec: 60, timeoutMs: 10000 }, exchange, matchesReply, replyRule,
};

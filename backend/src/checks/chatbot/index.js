const { performance } = require('perf_hooks');
const { JSONPath } = require('jsonpath-plus');
const { z, httpUrl, wsUrl, headers, authSchema, authSecrets, interpolate } = require('../common/schemas');
const { runRestStep } = require('../common/rest-step');
const websocket = require('../websocket');
const { pass, fail, failFromError, round } = require('../common/result');

const replyRule = z.object({ mode: z.enum(['non_empty', 'contains', 'jsonpath_equals']).default('non_empty'), value: z.string().max(500).optional() });

const schema = z.object({
  transport: z.enum(['rest', 'websocket']).default('rest'),
  url: z.union([httpUrl, wsUrl]),
  headers,
  auth: authSchema,
  bodyTemplate: z.string().max(5000).default('{"message":"{{message}}","userId":"{{userId}}","sessionId":"{{sessionId}}"}'),
  testMessage: z.string().min(1).max(500).default('Hello, are you there?'),
  replyPath: z.string().max(300).default('$.reply'),
  sessionPath: z.string().max(300).optional(),
  expectReply: replyRule.default({ mode: 'non_empty' }),
  errorPhrases: z.array(z.string().max(200)).max(20).default(['error', 'something went wrong', 'unavailable']),
  maxReplyMs: z.number().int().min(100).max(120000).default(15000),
  secondMessage: z.string().max(500).optional(),
});

const jsonString = (v) => JSON.stringify(String(v)).slice(1, -1);

function readReply(text, replyPath) {
  try {
    const json = JSON.parse(text);
    const hit = JSONPath({ path: replyPath, json, wrap: true })[0];
    return { reply: typeof hit === 'string' ? hit : hit == null ? '' : JSON.stringify(hit), json };
  } catch {
    return { reply: text, json: undefined };
  }
}

async function sendOne(config, ctx, message, vars) {
  const body = interpolate(config.bodyTemplate, { ...vars, message: jsonString(message) });
  const started = performance.now();
  if (config.transport === 'websocket') {
    const out = await websocket.exchange({
      url: config.url, headers: config.headers, message: body, rule: { mode: 'non_empty' }, timeoutMs: Math.min(ctx.timeoutMs, config.maxReplyMs), allowPrivate: ctx.allowPrivate,
    });
    return { ...readReply(out.text, config.replyPath), ms: out.replyMs };
  }
  const out = await runRestStep({ url: config.url, method: 'POST', headers: { 'X-Vigil-Test-User': '1', ...config.headers }, body, auth: config.auth, expectedStatus: ['200-299'] }, vars, ctx);
  if (out.failures.length) throw Object.assign(new Error(out.failures.join('; ')), { code: 'CHAT_HTTP' });
  return { ...readReply(out.res.body.toString('utf8'), config.replyPath), ms: round(performance.now() - started), statusCode: out.res.status };
}

function judge(config, reply) {
  if (!reply.trim()) return 'The bot returned an empty reply';
  const lower = reply.toLowerCase();
  const phrase = config.errorPhrases.find((p) => lower.includes(p.toLowerCase()));
  if (phrase) return `Reply contains the error phrase "${phrase}"`;
  const rule = config.expectReply;
  if (rule.mode === 'contains' && !lower.includes(String(rule.value ?? '').toLowerCase())) return `Reply does not contain "${rule.value}"`;
  if (rule.mode === 'jsonpath_equals' && reply !== rule.value) return `Reply is not "${rule.value}"`;
  return null;
}

async function run(config, ctx) {
  const vars = { userId: `vigil-monitor-${ctx.monitorId || 'test'}`, sessionId: `vigil-${Date.now()}` };
  const turns = [];
  try {
    for (const message of [config.testMessage, config.secondMessage].filter(Boolean)) {
      const r = await sendOne(config, ctx, message, vars);
      turns.push({ message, reply: r.reply.slice(0, 500), ms: r.ms });
      if (config.sessionPath && r.json) {
        const sid = JSONPath({ path: config.sessionPath, json: r.json, wrap: true })[0];
        if (sid) vars.sessionId = sid;
      }
      const problem = judge(config, r.reply);
      if (problem) return fail(problem, { responseMs: r.ms, metrics: { replyMs: r.ms, replyLength: r.reply.length }, reason: 'assertion', details: { turns } });
      if (r.ms > config.maxReplyMs) return fail(`Reply took ${r.ms} ms (limit ${config.maxReplyMs} ms)`, { responseMs: r.ms, metrics: { replyMs: r.ms, replyLength: r.reply.length }, reason: 'timeout', details: { turns } });
    }
    const last = turns[turns.length - 1];
    return pass({ responseMs: last.ms, metrics: { replyMs: last.ms, replyLength: last.reply.length }, message: `Bot replied in ${last.ms} ms`, details: { turns } });
  } catch (err) {
    return failFromError(err, { details: { turns }, reason: err.code === 'CHAT_HTTP' ? 'status' : undefined });
  }
}

module.exports = {
  type: 'chatbot', kind: 'pull', group: 'Chatbots', label: 'Chatbot', schema, run,
  secrets: authSecrets(), defaults: { intervalSec: 300, timeoutMs: 30000 },
};

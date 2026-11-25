const { z } = require('zod');
const { postJson } = require('./http');
const { hmacSha256 } = require('../../common/crypto');

const schema = z.object({
  url: z.string().url(), secret: z.string().max(200).optional(), headers: z.record(z.string().max(500)).default({}),
});

function sign(secret, body, ts) {
  return `t=${ts},v1=${hmacSha256(secret, `${ts}.${body}`)}`;
}

async function send(cfg, message) {
  const payload = {
    event: message.kind === 'recovered' ? 'incident.resolved' : message.kind === 'test' ? 'test' : `incident.${message.kind === 'opened' ? 'opened' : message.kind}`,
    title: message.title, text: message.text, severity: message.severity, url: message.url,
    monitor: { id: message.monitorId, name: message.monitorName, target: message.target }, incidentId: message.incidentId || null,
    fields: Object.fromEntries(message.fields), sentAt: new Date().toISOString(),
  };
  const body = JSON.stringify(payload);
  const ts = Math.floor(Date.now() / 1000);
  const headers = { ...cfg.headers };
  if (cfg.secret) headers['x-vigil-signature'] = sign(cfg.secret, body, ts);
  await postJson(cfg.url, payload, headers);
}

module.exports = { type: 'webhook', schema, secrets: ['secret'], send, sign };

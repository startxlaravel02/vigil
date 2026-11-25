const { z } = require('zod');
const { postJson } = require('./http');

const schema = z.object({
  webhookUrl: z.string().url().optional(),
  botToken: z.string().max(300).optional(),
  channel: z.string().max(100).optional(),
}).refine((v) => v.webhookUrl || (v.botToken && v.channel), 'Provide an incoming webhook URL, or a bot token and channel');

async function send(cfg, message) {
  const payload = {
    text: message.title,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `*${message.title}*\n${message.text}` } },
      ...(message.fields.length ? [{ type: 'section', fields: message.fields.map(([k, v]) => ({ type: 'mrkdwn', text: `*${k}*\n${v}` })) }] : []),
      { type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: 'Open in Vigil' }, url: message.url }] },
    ],
  };
  if (cfg.webhookUrl) return postJson(cfg.webhookUrl, payload);
  const res = await postJson('https://slack.com/api/chat.postMessage', { ...payload, channel: cfg.channel }, { authorization: `Bearer ${cfg.botToken}` });
  const body = JSON.parse(res.body.toString('utf8'));
  if (!body.ok) throw new Error(`Slack error: ${body.error}`);
  return undefined;
}

module.exports = { type: 'slack', schema, secrets: ['webhookUrl', 'botToken'], send };

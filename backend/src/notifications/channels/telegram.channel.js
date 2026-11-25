const { z } = require('zod');
const { postJson } = require('./http');

const schema = z.object({ botToken: z.string().regex(/^\d+:[\w-]{20,}$/, 'Looks like 123456:ABC... from @BotFather'), chatId: z.string().min(1).max(60) });

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

async function send(cfg, message) {
  const lines = [`<b>${esc(message.title)}</b>`, esc(message.text), ...message.fields.map(([k, v]) => `${esc(k)}: ${esc(v)}`)];
  const row = [];
  if (message.url.startsWith('https://')) row.push({ text: 'Open', url: message.url });
  if (message.incidentId && ['down', 'degraded'].includes(message.severity)) row.push({ text: 'Acknowledge', callback_data: `ack:${message.incidentId}` });
  await postJson(`https://api.telegram.org/bot${cfg.botToken}/sendMessage`, {
    chat_id: cfg.chatId, text: lines.join('\n'), parse_mode: 'HTML', disable_web_page_preview: true,
    reply_markup: row.length ? { inline_keyboard: [row] } : undefined,
  });
}

module.exports = { type: 'telegram', schema, secrets: ['botToken'], send };

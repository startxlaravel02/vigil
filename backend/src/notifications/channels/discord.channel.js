const { z } = require('zod');
const { postJson } = require('./http');

const schema = z.object({ webhookUrl: z.string().url().refine((u) => /discord(app)?\.com\/api\/webhooks\//.test(u), 'Not a Discord webhook URL') });
const COLORS = { down: 0xe5484d, degraded: 0xd98a00, up: 0x12a150, info: 0x3b5bdb };

async function send(cfg, message) {
  await postJson(cfg.webhookUrl, {
    embeds: [{
      title: message.title.slice(0, 250), description: message.text.slice(0, 2000), url: message.url, color: COLORS[message.severity] || COLORS.info,
      fields: message.fields.map(([name, value]) => ({ name, value: String(value).slice(0, 250), inline: true })), timestamp: new Date().toISOString(),
    }],
  });
}

module.exports = { type: 'discord', schema, secrets: ['webhookUrl'], send };

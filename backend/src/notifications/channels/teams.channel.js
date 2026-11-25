const { z } = require('zod');
const { postJson } = require('./http');

const schema = z.object({ webhookUrl: z.string().url() });
const COLORS = { down: 'E5484D', degraded: 'D98A00', up: '12A150', info: '3B5BDB' };

async function send(cfg, message) {
  await postJson(cfg.webhookUrl, {
    '@type': 'MessageCard', '@context': 'http://schema.org/extensions', themeColor: COLORS[message.severity] || COLORS.info,
    summary: message.title, title: message.title, text: message.text,
    sections: [{ facts: message.fields.map(([name, value]) => ({ name, value })) }],
    potentialAction: [{ '@type': 'OpenUri', name: 'Open in Vigil', targets: [{ os: 'default', uri: message.url }] }],
  });
}

module.exports = { type: 'teams', schema, secrets: ['webhookUrl'], send };

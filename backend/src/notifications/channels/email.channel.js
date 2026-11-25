const { z } = require('zod');
const { emailParts } = require('../message');

const schema = z.object({
  to: z.array(z.string().email()).min(1).max(20),
  smtp: z.object({
    host: z.string().max(255), port: z.coerce.number().int().min(1).max(65535).default(587), secure: z.boolean().default(false),
    user: z.string().max(200).optional(), pass: z.string().max(500).optional(), from: z.string().max(200).optional(),
  }).optional(),
});

async function send(cfg, message, { mailer }) {
  const parts = emailParts(message);
  await mailer.send({ to: cfg.to, subject: parts.subject, text: parts.text, html: parts.html, smtp: cfg.smtp });
}

module.exports = { type: 'email', schema, secrets: ['smtp.pass'], send };

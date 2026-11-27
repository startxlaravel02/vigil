const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { ImapFlow } = require('imapflow');
const { performance } = require('perf_hooks');
const { z, host, port } = require('../common/schemas');
const { resolveGuarded } = require('../../common/ssrf-guard');
const { LineClient } = require('../common/line-client');
const { pass, fail, failFromError, round } = require('../common/result');

const mailbox = z.object({ host, port, secure: z.boolean().default(true), user: z.string().max(200), pass: z.string().max(500) });

const schema = z.object({
  smtp: mailbox.extend({ from: z.string().email().optional() }),
  receive: mailbox.extend({ protocol: z.enum(['imap', 'pop3']).default('imap'), folder: z.string().max(100).default('INBOX') }),
  testRecipient: z.string().email(),
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function send(config, subject, ctx) {
  const [target] = await resolveGuarded(config.smtp.host, { allowPrivate: ctx.allowPrivate });
  const transport = nodemailer.createTransport({
    host: target.address, port: config.smtp.port, secure: config.smtp.secure, name: 'vigil.monitor',
    auth: { user: config.smtp.user, pass: config.smtp.pass }, tls: { servername: config.smtp.host },
    connectionTimeout: ctx.timeoutMs, greetingTimeout: ctx.timeoutMs, socketTimeout: ctx.timeoutMs,
  });
  const started = performance.now();
  await transport.sendMail({
    from: config.smtp.from || config.smtp.user, to: config.testRecipient, subject, text: 'Automated delivery test from Vigil. Safe to delete.',
  });
  transport.close();
  return round(performance.now() - started);
}

async function findViaImap(config, subject, ctx, deadline) {
  const [target] = await resolveGuarded(config.receive.host, { allowPrivate: ctx.allowPrivate });
  const client = new ImapFlow({
    host: target.address, port: config.receive.port, secure: config.receive.secure, logger: false,
    auth: { user: config.receive.user, pass: config.receive.pass }, tls: { servername: config.receive.host }, socketTimeout: ctx.timeoutMs,
  });
  await client.connect();
  try {
    while (Date.now() < deadline) {
      const lock = await client.getMailboxLock(config.receive.folder);
      try {
        const hits = await client.search({ subject });
        if (hits.length) {
          await client.messageDelete(hits, { uid: false });
          return true;
        }
      } finally {
        lock.release();
      }
      await sleep(2000);
    }
    return false;
  } finally {
    await client.logout().catch(() => {});
  }
}

async function findViaPop3(config, subject, ctx, deadline) {
  await resolveGuarded(config.receive.host, { allowPrivate: ctx.allowPrivate });
  while (Date.now() < deadline) {
    const c = await LineClient.connect({ host: config.receive.host, port: config.receive.port, tlsMode: config.receive.secure ? 'tls' : 'none', allowPrivate: ctx.allowPrivate, timeoutMs: ctx.timeoutMs });
    try {
      await c.readLine();
      c.write(`USER ${config.receive.user}`); await c.readLine();
      c.write(`PASS ${config.receive.pass}`);
      if (!(await c.readLine()).startsWith('+OK')) throw new Error('POP3 login failed');
      c.write('STAT');
      const count = Number((await c.readLine()).split(' ')[1]);
      for (let i = count; i > Math.max(0, count - 20); i--) {
        c.write(`TOP ${i} 0`);
        let head = '';
        for (let l = await c.readLine(); l !== '.'; l = await c.readLine()) head += `${l}\n`;
        if (head.includes(subject)) { c.write(`DELE ${i}`); await c.readLine(); c.write('QUIT'); await c.readLine().catch(() => {}); return true; }
      }
      c.write('QUIT');
    } finally {
      c.end();
    }
    await sleep(2500);
  }
  return false;
}

async function run(config, ctx) {
  const subject = `Vigil delivery test ${crypto.randomBytes(6).toString('hex')}`;
  const timeoutMs = Math.max(ctx.timeoutMs, 15000);
  const started = performance.now();
  let sendMs;
  try {
    sendMs = await send(config, subject, ctx);
  } catch (err) {
    return failFromError(err, { message: `Sending failed: ${err.message}` });
  }
  try {
    const finder = config.receive.protocol === 'imap' ? findViaImap : findViaPop3;
    const found = await finder(config, subject, ctx, Date.now() + timeoutMs);
    const delay = round(performance.now() - started);
    if (!found) return fail(`Message not delivered within ${Math.round(timeoutMs / 1000)} s`, { metrics: { send: sendMs }, responseMs: delay, reason: 'timeout' });
    return pass({ responseMs: delay, metrics: { send: sendMs, deliveryDelay: delay }, message: `Delivered in ${delay} ms` });
  } catch (err) {
    return failFromError(err, { message: `Receiving failed: ${err.message}`, metrics: { send: sendMs } });
  }
}

module.exports = {
  type: 'mail_delivery', kind: 'pull', group: 'Mail', label: 'Mail delivery', schema, run,
  secrets: ['smtp.pass', 'receive.pass'], defaults: { intervalSec: 900, timeoutMs: 60000 },
};

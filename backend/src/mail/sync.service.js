const { Injectable, Dependencies } = require('@nestjs/common');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const { DatabaseService } = require('../database/database.service');
const { QueueService } = require('../queue/queue.service');
const { EventsService } = require('../events/events.service');
const { PipelineService } = require('../results/pipeline.service');
const { MailAccountsService } = require('./accounts.service');
const { MailOrganizeService } = require('./organize.service');
const { pass } = require('../checks/common/result');
const { normalizeSubject, addressList, snippetOf, saveBody, saveAttachment } = require('./mail-parse');
const config = require('../config');
const { logger } = require('../common/logger');

const INITIAL_MESSAGES = 200;
const ROLE_BY_USE = { '\\Sent': 'sent', '\\Drafts': 'drafts', '\\Trash': 'trash', '\\Junk': 'spam', '\\Archive': 'archive', '\\All': 'archive' };
const SYNC_ROLES = new Set(['inbox', 'sent', 'archive', 'spam']);
const AUTH_ERROR = /auth|credential|invalid|login|password/i;

function roleOf(box) {
  if (box.path.toUpperCase() === 'INBOX') return 'inbox';
  return ROLE_BY_USE[box.specialUse] || null;
}

// One long-lived IMAP connection per mailbox (role "mail"): full sync, then IDLE for pushes, with exponential backoff on errors
@Injectable()
@Dependencies(DatabaseService, QueueService, EventsService, PipelineService, MailAccountsService, MailOrganizeService)
class MailSyncService {
  constructor(db, queue, events, pipeline, accounts, organize) {
    Object.assign(this, { db, queue, events, pipeline, accounts, organize });
    this.workers = new Map();
    this.stopped = false;
  }

  async onApplicationBootstrap() {
    if (!config.hasRole('mail')) return;
    await this.queue.work('mailCommand', { workers: 1, batchSize: 5 }, (job) => this.runCommand(job.data));
    this.supervisor = setInterval(() => this.supervise().catch((err) => logger.warn({ err }, 'mail supervisor failed')), 30000);
    this.supervisor.unref();
    await this.supervise();
  }

  async onModuleDestroy() {
    this.stopped = true;
    clearInterval(this.supervisor);
    for (const w of this.workers.values()) w.client?.close();
  }

  async supervise() {
    const rows = await this.db.query("SELECT id FROM mail_accounts WHERE NOT COALESCE((settings->>'demo')::boolean, false)");
    const wanted = new Set(rows.map((r) => r.id));
    for (const id of wanted) if (!this.workers.has(id)) this.start(id);
    for (const [id, w] of this.workers) if (!wanted.has(id)) { w.stop = true; w.client?.close(); this.workers.delete(id); }
  }

  start(id) {
    const worker = { stop: false, client: null };
    this.workers.set(id, worker);
    this.run(id, worker).catch((err) => logger.error({ err, accountId: id }, 'mail worker crashed')).finally(() => this.workers.delete(id));
  }

  async run(id, worker) {
    let delay = 5000;
    while (!this.stopped && !worker.stop) {
      try {
        await this.session(id, worker);
        delay = 5000;
      } catch (err) {
        const text = String(err.response || err.message || err).slice(0, 300);
        const status = AUTH_ERROR.test(text) ? 'needs_attention' : 'error';
        await this.db.query('UPDATE mail_accounts SET status = $2, sync_error = $3 WHERE id = $1', [id, status, text]);
        logger.warn({ accountId: id, error: text }, 'mail sync error');
        await new Promise((r) => setTimeout(r, delay));
        delay = Math.min(delay * 2, 300000);
      }
    }
  }

  async session(id, worker) {
    const account = await this.db.one('SELECT * FROM mail_accounts WHERE id = $1', [id]);
    if (!account) { worker.stop = true; return; }
    const client = new ImapFlow(this.accounts.imapOptions(account.settings, await this.accounts.credentialsFor(account)));
    worker.client = client;
    client.on('error', (err) => logger.warn({ accountId: id, err: err.message }, 'imap client error'));
    await client.connect();
    try {
      for (;;) {
        const started = Date.now();
        const folders = await this.syncFolders(client, account);
        for (const f of folders.filter((x) => SYNC_ROLES.has(x.role))) await this.syncFolder(client, account, f);
        await this.markHealthy(account, Date.now() - started);
        if (worker.stop || this.stopped) break;
        const lock = await client.getMailboxLock('INBOX');
        try { await client.idle(); } finally { lock.release(); }
      }
    } finally {
      await client.logout().catch(() => {});
    }
  }

  async syncFolders(client, account) {
    const out = [];
    for (const box of await client.list()) {
      if (box.flags?.has('\\Noselect')) continue;
      const role = roleOf(box);
      const row = await this.db.one(
        'INSERT INTO mail_folders (account_id, path, role) VALUES ($1, $2, $3) ON CONFLICT (account_id, path) DO UPDATE SET role = COALESCE(EXCLUDED.role, mail_folders.role) RETURNING *', [account.id, box.path, role]);
      out.push(row);
    }
    return out;
  }

  async syncFolder(client, account, folder) {
    const lock = await client.getMailboxLock(folder.path);
    try {
      const status = client.mailbox;
      let lastUid = Number(folder.last_uid);
      if (folder.uidvalidity && Number(folder.uidvalidity) !== Number(status.uidValidity)) {
        await this.db.query('DELETE FROM mail_messages WHERE folder_id = $1', [folder.id]);
        lastUid = 0;
      }
      const range = lastUid > 0 ? `${lastUid + 1}:*` : `${Math.max(1, status.exists - INITIAL_MESSAGES + 1)}:*`;
      const byUid = lastUid > 0;
      let newest = lastUid;
      for await (const msg of client.fetch(range, { uid: true, flags: true, internalDate: true, source: true }, { uid: byUid })) {
        if (msg.uid <= lastUid) continue;
        await this.store(account, folder, msg).catch((err) => logger.warn({ err: err.message, uid: msg.uid }, 'message store failed'));
        newest = Math.max(newest, msg.uid);
      }
      await this.syncFlags(client, folder);
      await this.db.query('UPDATE mail_folders SET uidvalidity = $2, last_uid = $3, initial_done = true WHERE id = $1', [folder.id, status.uidValidity, newest]);
      if (newest > lastUid) this.events.emit(account.org_id, 'mail.updated', {});
    } finally {
      lock.release();
    }
  }

  // Read and starred flags changed elsewhere (phone, webmail) are mirrored for the most recent messages
  async syncFlags(client, folder) {
    const rows = await this.db.query('SELECT uid, is_read, is_starred FROM mail_messages WHERE folder_id = $1 AND uid > 0 ORDER BY uid DESC LIMIT 300', [folder.id]);
    if (!rows.length) return;
    const known = new Map(rows.map((r) => [Number(r.uid), r]));
    for await (const m of client.fetch(`${rows[rows.length - 1].uid}:*`, { uid: true, flags: true }, { uid: true })) {
      const r = known.get(m.uid);
      if (!r) continue;
      const read = m.flags.has('\\Seen');
      const starred = m.flags.has('\\Flagged');
      if (read !== r.is_read || starred !== r.is_starred) await this.db.query('UPDATE mail_messages SET is_read = $3, is_starred = $4 WHERE folder_id = $1 AND uid = $2', [folder.id, m.uid, read, starred]);
    }
  }

  async store(account, folder, msg) {
    const mail = await simpleParser(msg.source);
    const messageId = mail.messageId || null;
    const refs = [mail.inReplyTo, ...(Array.isArray(mail.references) ? mail.references : [mail.references])].filter(Boolean);
    const subjectNorm = normalizeSubject(mail.subject);
    let thread = refs.length ? await this.db.one('SELECT thread_id AS id FROM mail_messages WHERE account_id = $1 AND message_id = ANY($2) AND thread_id IS NOT NULL LIMIT 1', [account.id, refs]) : null;
    if (!thread && refs.length) thread = await this.db.one("SELECT id FROM mail_threads WHERE org_id = $1 AND subject_norm = $2 AND last_message_at > now() - interval '14 days' ORDER BY last_message_at DESC LIMIT 1", [account.org_id, subjectNorm]);
    const when = msg.internalDate || mail.date || new Date();
    if (thread) await this.db.query('UPDATE mail_threads SET last_message_at = GREATEST(last_message_at, $2), message_count = message_count + 1 WHERE id = $1', [thread.id, when]);
    else thread = await this.db.one('INSERT INTO mail_threads (org_id, subject_norm, last_message_at) VALUES ($1, $2, $3) RETURNING id', [account.org_id, subjectNorm, when]);
    const from = addressList(mail.from)[0] || { name: '', email: '' };
    const text = mail.text || '';
    const row = await this.db.insertRow('mail_messages', {
      orgId: account.org_id, accountId: account.id, folderId: folder.id, threadId: thread.id, uid: msg.uid, messageId, inReplyTo: mail.inReplyTo || null, fromEmail: from.email, fromName: from.name,
      toJson: addressList(mail.to), ccJson: addressList(mail.cc), subject: (mail.subject || '').slice(0, 500), snippet: snippetOf(text), bodyText: text.slice(0, 200000),
      bodyPath: saveBody(account.org_id, account.id, mail.html || ''), receivedAt: when, isRead: msg.flags.has('\\Seen'), isStarred: msg.flags.has('\\Flagged'), hasAttachments: mail.attachments.length > 0,
    });
    for (const a of mail.attachments.slice(0, 20)) {
      await this.db.insertRow('mail_attachments', {
        messageId: row.id, filename: a.filename || 'attachment', mime: a.contentType, size: a.size || a.content.length, storagePath: saveAttachment(account.org_id, account.id, a.filename || 'attachment', a.content),
        contentId: a.cid || null,
      });
    }
    if (folder.role === 'inbox') await this.organize.applyRules(account.org_id, { id: row.id, account_id: account.id, thread_id: thread.id, from_name: from.name, from_email: from.email, to_json: addressList(mail.to), subject: mail.subject, body_text: text });
  }

  async markHealthy(account, durationMs) {
    await this.db.query("UPDATE mail_accounts SET status = 'connected', sync_error = NULL, last_sync_at = now(), sync_lag_ms = $2 WHERE id = $1", [account.id, durationMs]);
    if (account.monitor_id) {
      const monitor = await this.db.one('SELECT * FROM monitors WHERE id = $1', [account.monitor_id]);
      if (monitor) await this.pipeline.recordPush(monitor, pass({ message: `Synced in ${durationMs} ms`, responseMs: durationMs, metrics: { syncLagMs: durationMs } }));
    }
  }

  // Mirrors local changes (read, star, move, delete) onto the server
  async runCommand({ op, items }) {
    for (const [accountId, group] of Object.entries(items.reduce((a, i) => ({ ...a, [i.accountId]: [...(a[i.accountId] || []), i] }), {}))) {
      const account = await this.db.one('SELECT * FROM mail_accounts WHERE id = $1', [accountId]);
      if (!account) continue;
      const client = new ImapFlow(this.accounts.imapOptions(account.settings, await this.accounts.credentialsFor(account)));
      await client.connect();
      try {
        for (const item of group) await this.applyOp(client, account, op, item);
      } finally {
        await client.logout().catch(() => {});
      }
    }
  }

  async applyOp(client, account, op, item) {
    const lock = await client.getMailboxLock(item.path);
    try {
      const uids = item.uids.join(',');
      if (op === 'read') await client.messageFlagsAdd(uids, ['\\Seen'], { uid: true });
      else if (op === 'unread') await client.messageFlagsRemove(uids, ['\\Seen'], { uid: true });
      else if (op === 'star') await client.messageFlagsAdd(uids, ['\\Flagged'], { uid: true });
      else if (op === 'unstar') await client.messageFlagsRemove(uids, ['\\Flagged'], { uid: true });
      else if (op === 'delete') await client.messageDelete(uids, { uid: true });
      else if (op === 'move') await this.applyMove(client, account, item, uids);
    } finally {
      lock.release();
    }
  }

  async applyMove(client, account, item, uids) {
    const res = await client.messageMove(uids, item.targetPath, { uid: true });
    const folder = await this.db.one('SELECT id FROM mail_folders WHERE account_id = $1 AND path = $2', [account.id, item.targetPath]);
    if (!folder) return;
    for (const oldUid of item.uids) {
      const temp = -oldUid - 1000000000000;
      const fresh = res && res.uidMap && res.uidMap.get(oldUid);
      if (fresh) await this.db.query('UPDATE mail_messages SET uid = $4 WHERE account_id = $1 AND folder_id = $2 AND uid = $3', [account.id, folder.id, temp, fresh]);
      else await this.db.query('DELETE FROM mail_messages WHERE account_id = $1 AND folder_id = $2 AND uid = $3', [account.id, folder.id, temp]);
    }
  }
}

module.exports = { MailSyncService };

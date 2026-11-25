const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { LimitsService } = require('../billing/limits.service');
const { EventsService } = require('../events/events.service');
const { MailAccountsService } = require('./accounts.service');
const { saveAttachment, readAttachment, saveBody, snippetOf, normalizeSubject } = require('./mail-parse');
const { notFound, validationFailed, forbidden } = require('../common/errors');
const config = require('../config');
const { logger } = require('../common/logger');
const path = require('path');
const crypto = require('crypto');

const MAX_ATTEMPTS = 5;
const htmlToText = (html) => String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();

@Injectable()
@Dependencies(DatabaseService, AuditService, LimitsService, EventsService, MailAccountsService)
class MailComposeService {
  constructor(db, audit, limits, events, accounts) {
    Object.assign(this, { db, audit, limits, events, accounts });
  }

  onApplicationBootstrap() {
    if (!config.hasRole('mail')) return;
    this.timer = setInterval(() => this.processOutbox().catch((err) => logger.warn({ err }, 'outbox failed')), 10000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async saveDraft(auth, body, publicId) {
    const account = await this.accounts.row(auth, body.accountId);
    const payload = { ...body.payload, accountId: body.accountId };
    if (publicId) {
      const rows = await this.db.query('UPDATE mail_drafts SET payload = $4, account_id = $5 WHERE org_id = $1 AND user_id = $2 AND public_id = $3 RETURNING public_id', [auth.orgId, auth.userId, publicId, JSON.stringify(payload), account.id]);
      if (!rows.length) throw notFound('Draft');
      return { id: rows[0].public_id };
    }
    const row = await this.db.insertRow('mail_drafts', { orgId: auth.orgId, accountId: account.id, userId: auth.userId, payload });
    return { id: row.publicId };
  }

  async drafts(auth) {
    const rows = await this.db.query('SELECT d.public_id, d.payload, d.updated_at FROM mail_drafts d WHERE d.org_id = $1 AND d.user_id = $2 ORDER BY d.updated_at DESC', [auth.orgId, auth.userId]);
    return { data: rows.map((d) => ({ id: d.public_id, ...d.payload, updatedAt: d.updated_at })) };
  }

  async removeDraft(auth, publicId) {
    await this.db.query('DELETE FROM mail_drafts WHERE org_id = $1 AND user_id = $2 AND public_id = $3', [auth.orgId, auth.userId, publicId]);
    return { ok: true };
  }

  async upload(auth, filename, mime, buffer) {
    if (!buffer?.length) throw validationFailed([{ path: 'file', message: 'Empty file' }]);
    const rel = saveAttachment(auth.orgId, 'uploads', filename, buffer);
    return { path: rel, filename, mime: mime || 'application/octet-stream', size: buffer.length };
  }

  async attachment(auth, id) {
    const a = await this.db.one('SELECT a.*, m.org_id FROM mail_attachments a JOIN mail_messages m ON m.id = a.message_id WHERE a.id = $1', [id]);
    if (!a || a.org_id !== auth.orgId) throw notFound('Attachment');
    return { filename: a.filename, mime: a.mime, content: readAttachment(a.storage_path) };
  }

  // Queue the message; send_at in the future makes it a scheduled send, and failures are retried by the outbox loop
  async send(auth, body) {
    const account = await this.accounts.row(auth, body.accountId);
    if (!body.to?.length) throw validationFailed([{ path: 'to', message: 'Add at least one recipient' }]);
    await this.limits.assertMailSends(auth.orgId);
    for (const a of body.attachments || []) {
      if (!String(a.path).startsWith(`${auth.orgId}${path.sep}`) && !String(a.path).startsWith(`${auth.orgId}/`)) throw forbidden('Invalid attachment');
    }
    const row = await this.db.insertRow('mail_outbox', { orgId: auth.orgId, accountId: account.id, userId: auth.userId, payload: body, sendAt: body.sendAt ? new Date(body.sendAt) : new Date(), status: 'queued', attempts: 0 });
    if (body.draftId) await this.removeDraft(auth, body.draftId);
    if (!body.sendAt) await this.deliver((await this.db.one('SELECT * FROM mail_outbox WHERE id = $1', [row.id])));
    return { queued: true, scheduled: !!body.sendAt };
  }

  async processOutbox() {
    const rows = await this.db.query(
      `UPDATE mail_outbox SET status = 'sending' WHERE id IN (SELECT id FROM mail_outbox WHERE status IN ('queued', 'retry') AND send_at <= now() ORDER BY send_at LIMIT 10 FOR UPDATE SKIP LOCKED) RETURNING *`);
    for (const r of rows) await this.deliver(r);
  }

  async deliver(item) {
    await this.db.query("UPDATE mail_outbox SET status = 'sending', attempts = attempts + 1 WHERE id = $1", [item.id]);
    const attempts = item.attempts + 1;
    try {
      const account = await this.db.one('SELECT * FROM mail_accounts WHERE id = $1', [item.account_id]);
      const p = item.payload;
      const html = p.html || `<p>${String(p.text || '').replace(/\n/g, '<br>')}</p>`;
      const messageId = `<${crypto.randomUUID()}@${account.email.split('@')[1]}>`;
      if (!account.settings.demo) {
        const creds = await this.accounts.credentialsFor(account);
        await this.accounts.smtpTransport(account.settings, creds).sendMail({
          from: { name: account.display_name || '', address: account.email }, to: p.to, cc: p.cc, bcc: p.bcc, subject: p.subject, html, text: p.text || htmlToText(html),
          messageId, inReplyTo: p.inReplyTo, references: p.references,
          attachments: (p.attachments || []).map((a) => ({ filename: a.filename, path: path.join(config.mailStoragePath, a.path), contentType: a.mime })),
        });
      } else logger.info({ to: p.to, subject: p.subject }, 'demo mailbox: message stored, not sent');
      await this.storeSent(account, item, p, html, messageId);
      await this.limits.countMailSend(item.org_id);
      await this.db.query("UPDATE mail_outbox SET status = 'sent', error = NULL WHERE id = $1", [item.id]);
      this.events.emit(item.org_id, 'mail.updated', {});
    } catch (err) {
      const failed = attempts >= MAX_ATTEMPTS;
      await this.db.query('UPDATE mail_outbox SET status = $2, error = $3, send_at = $4 WHERE id = $1', [item.id, failed ? 'failed' : 'retry', String(err.message).slice(0, 300), new Date(Date.now() + 60000 * attempts)]);
      logger.warn({ outboxId: item.id, err: err.message }, 'mail send failed');
    }
  }

  async storeSent(account, item, p, html, messageId) {
    const folder = await this.db.one("SELECT id FROM mail_folders WHERE account_id = $1 AND role = 'sent'", [account.id])
      || (await this.db.one("INSERT INTO mail_folders (account_id, path, role) VALUES ($1, 'Sent', 'sent') ON CONFLICT (account_id, path) DO UPDATE SET role = 'sent' RETURNING id", [account.id]));
    let thread = p.inReplyTo ? await this.db.one('SELECT thread_id AS id FROM mail_messages WHERE account_id = $1 AND message_id = $2 AND thread_id IS NOT NULL LIMIT 1', [account.id, p.inReplyTo]) : null;
    if (!thread) thread = await this.db.one('INSERT INTO mail_threads (org_id, subject_norm, last_message_at) VALUES ($1, $2, now()) RETURNING id', [account.org_id, normalizeSubject(p.subject)]);
    else await this.db.query('UPDATE mail_threads SET last_message_at = now(), message_count = message_count + 1 WHERE id = $1', [thread.id]);
    const text = p.text || htmlToText(html);
    await this.db.insertRow('mail_messages', {
      orgId: account.org_id, accountId: account.id, folderId: folder.id, threadId: thread.id, uid: -Date.now(), messageId, inReplyTo: p.inReplyTo || null, fromEmail: account.email,
      fromName: account.display_name || '', toJson: p.to, ccJson: p.cc || [], subject: p.subject, snippet: snippetOf(text), bodyText: text, bodyPath: saveBody(account.org_id, account.id, html),
      receivedAt: new Date(), isRead: true, isStarred: false, hasAttachments: !!p.attachments?.length,
    });
  }

  async outbox(auth) {
    const rows = await this.db.query("SELECT id, payload, send_at, status, attempts, error FROM mail_outbox WHERE org_id = $1 AND status <> 'sent' ORDER BY send_at DESC LIMIT 50", [auth.orgId]);
    return { data: rows.map((r) => ({ id: r.id, to: r.payload.to, subject: r.payload.subject, sendAt: r.send_at, status: r.status, attempts: r.attempts, error: r.error })) };
  }
}

module.exports = { MailComposeService };

const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { QueueService } = require('../queue/queue.service');
const { EventsService } = require('../events/events.service');
const { InboxService } = require('../notifications/inbox.service');
const { MailAccountsService } = require('./accounts.service');
const { offsetResult } = require('../common/pagination');
const { notFound, badRequest } = require('../common/errors');
const { sanitizeMail, readBody } = require('./mail-parse');
const config = require('../config');
const { logger } = require('../common/logger');

const FOLDER_ROLES = ['inbox', 'sent', 'drafts', 'trash', 'spam', 'archive'];
const MOVES = { archive: 'archive', trash: 'trash', spam: 'spam', inbox: 'inbox' };

@Injectable()
@Dependencies(DatabaseService, QueueService, EventsService, InboxService, MailAccountsService)
class MailThreadsService {
  constructor(db, queue, events, inbox, accounts) {
    Object.assign(this, { db, queue, events, inbox, accounts });
  }

  onApplicationBootstrap() {
    if (!config.hasRole('scheduler')) return;
    this.timer = setInterval(() => this.wakeSnoozed().catch((err) => logger.warn({ err }, 'snooze wake failed')), 60000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async visibleAccountIds(auth, accountPublicId) {
    const rows = await this.db.query(`SELECT a.id, a.public_id FROM mail_accounts a WHERE a.org_id = $1 ${this.accounts.visibleSql(auth)}`, [auth.orgId]);
    const picked = accountPublicId ? rows.filter((r) => r.public_id === accountPublicId) : rows;
    return picked.map((r) => r.id);
  }

  async list(auth, q) {
    const accountIds = await this.visibleAccountIds(auth, q.accountId);
    if (!accountIds.length) return offsetResult([], q, 0);
    const P = [];
    const ph = (v) => { P.push(v); return `$${P.length}`; };
    const inner = [`m.account_id = ANY(${ph(accountIds)}::bigint[])`];
    if (q.folder === 'starred') inner.push('m.is_starred');
    else if (q.folder && q.folder !== 'all') inner.push(`f.role = ${ph(q.folder)}`);
    if (q.q) inner.push(`m.search_vector @@ websearch_to_tsquery('simple', ${ph(q.q)})`);
    if (q.labelId) inner.push(`EXISTS (SELECT 1 FROM mail_message_labels ml JOIN mail_labels l ON l.id = ml.label_id WHERE ml.message_id = m.id AND l.public_id = ${ph(q.labelId)})`);
    const outer = [`t.org_id = ${ph(auth.orgId)}`, q.snoozed ? 't.snoozed_until > now()' : '(t.snoozed_until IS NULL OR t.snoozed_until <= now())'];
    if (q.assigned === 'me') outer.push(`t.assigned_to = ${ph(auth.userId)}`);
    else if (q.assigned === 'unassigned') outer.push('t.assigned_to IS NULL');
    if (q.unread) outer.push('agg.unread > 0');
    const base = `
      FROM mail_threads t
      JOIN LATERAL (
        SELECT count(*)::int AS n, count(*) FILTER (WHERE NOT m.is_read)::int AS unread, bool_or(m.is_starred) AS starred, bool_or(m.has_attachments) AS has_att,
          (array_agg(m.id ORDER BY m.received_at DESC))[1] AS last_id
        FROM mail_messages m JOIN mail_folders f ON f.id = m.folder_id WHERE ${inner.join(' AND ')} AND m.thread_id = t.id
      ) agg ON agg.n > 0
      JOIN mail_messages lm ON lm.id = agg.last_id
      JOIN mail_accounts a ON a.id = lm.account_id
      LEFT JOIN users au ON au.id = t.assigned_to
      WHERE ${outer.join(' AND ')}`;
    const total = (await this.db.one(`SELECT count(*)::int AS n ${base}`, P)).n;
    const rows = await this.db.query(
      `SELECT t.public_id, t.last_message_at, t.message_count, t.snoozed_until, au.public_id AS assignee_id, au.name AS assignee_name, agg.unread, agg.starred, agg.has_att,
         lm.subject, lm.snippet, lm.from_name, lm.from_email, a.email AS account_email, a.color AS account_color, a.public_id AS account_id,
         COALESCE((SELECT json_agg(DISTINCT jsonb_build_object('id', l.public_id, 'name', l.name, 'color', l.color)::text) FROM mail_message_labels ml JOIN mail_labels l ON l.id = ml.label_id
           JOIN mail_messages mm ON mm.id = ml.message_id WHERE mm.thread_id = t.id), '[]') AS labels
       ${base} ORDER BY t.last_message_at DESC, t.id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`, P);
    return offsetResult(rows.map((r) => ({
      id: r.public_id, subject: r.subject, snippet: r.snippet, from: r.from_name || r.from_email, fromEmail: r.from_email, lastMessageAt: r.last_message_at, messageCount: r.message_count,
      unread: r.unread, starred: r.starred, hasAttachments: r.has_att, snoozedUntil: r.snoozed_until, assigneeId: r.assignee_id, assigneeName: r.assignee_name,
      accountId: r.account_id, accountEmail: r.account_email, accountColor: r.account_color, labels: r.labels.map((l) => JSON.parse(l)),
    })), q, total);
  }

  async threadRow(auth, publicId) {
    const ids = await this.visibleAccountIds(auth);
    const t = await this.db.one('SELECT * FROM mail_threads WHERE org_id = $1 AND public_id = $2', [auth.orgId, publicId]);
    if (!t || !ids.length) throw notFound('Conversation');
    const visible = await this.db.one('SELECT 1 AS ok FROM mail_messages WHERE thread_id = $1 AND account_id = ANY($2::bigint[]) LIMIT 1', [t.id, ids]);
    if (!visible) throw notFound('Conversation');
    return { t, ids };
  }

  async detail(auth, publicId, { images = false } = {}) {
    const { t, ids } = await this.threadRow(auth, publicId);
    const msgs = await this.db.query(
      `SELECT m.*, f.role AS folder_role, a.email AS account_email, a.public_id AS account_public_id FROM mail_messages m JOIN mail_folders f ON f.id = m.folder_id JOIN mail_accounts a ON a.id = m.account_id
       WHERE m.thread_id = $1 AND m.account_id = ANY($2::bigint[]) ORDER BY m.received_at, m.id`, [t.id, ids]);
    const msgIds = msgs.map((m) => m.id);
    const [atts, labels, notes, assignee] = await Promise.all([
      this.db.query('SELECT id, message_id, filename, mime, size, content_id FROM mail_attachments WHERE message_id = ANY($1)', [msgIds]),
      this.db.query('SELECT DISTINCT l.public_id, l.name, l.color FROM mail_message_labels ml JOIN mail_labels l ON l.id = ml.label_id WHERE ml.message_id = ANY($1)', [msgIds]),
      this.db.query('SELECT n.public_id, n.body, n.created_at, u.name AS author FROM mail_notes n JOIN users u ON u.id = n.user_id WHERE n.thread_id = $1 ORDER BY n.created_at', [t.id]),
      t.assigned_to ? this.db.one('SELECT public_id, name FROM users WHERE id = $1', [t.assigned_to]) : null,
    ]);
    const messages = msgs.map((m) => {
      const html = m.body_path ? readBody(m.body_path) : '';
      const cid = new Map(atts.filter((a) => a.message_id === m.id && a.content_id).map((a) => [a.content_id.replace(/[<>]/g, ''), a.id]));
      const clean = html ? sanitizeMail(html, { allowRemoteImages: images }).replace(/src="cid:([^"]+)"/g, (_, c) => `src="/api/v1/mail/attachments/${cid.get(c) || 0}/inline"`) : '';
      return {
        id: m.public_id, accountId: m.account_public_id, folder: m.folder_role, fromName: m.from_name, fromEmail: m.from_email, to: m.to_json, cc: m.cc_json, subject: m.subject,
        receivedAt: m.received_at, read: m.is_read, starred: m.is_starred, html: clean, text: m.body_text, hasRemoteImages: !images && /<img[^>]+src=["']https?:/i.test(html),
        attachments: atts.filter((a) => a.message_id === m.id && !a.content_id).map((a) => ({ id: a.id, filename: a.filename, mime: a.mime, size: a.size })),
      };
    });
    return {
      id: t.public_id, subject: messages[messages.length - 1]?.subject || t.subject_norm, snoozedUntil: t.snoozed_until, assignee: assignee ? { id: assignee.public_id, name: assignee.name } : null,
      labels: labels.map((l) => ({ id: l.public_id, name: l.name, color: l.color })), messages, notes: notes.map((n) => ({ id: n.public_id, body: n.body, author: n.author, createdAt: n.created_at })),
    };
  }

  async act(auth, publicId, body) {
    const { t, ids } = await this.threadRow(auth, publicId);
    const scope = 'thread_id = $1 AND account_id = ANY($2::bigint[])';
    const args = [t.id, ids];
    const mirror = (op) => this.mirror(t.id, ids, op);
    switch (body.action) {
      case 'read': case 'unread':
        await this.db.query(`UPDATE mail_messages SET is_read = $3 WHERE ${scope}`, [...args, body.action === 'read']);
        await mirror(body.action);
        break;
      case 'star': case 'unstar':
        await this.db.query(`UPDATE mail_messages SET is_starred = $3 WHERE ${scope}`, [...args, body.action === 'star']);
        await mirror(body.action);
        break;
      case 'archive': case 'trash': case 'spam': case 'inbox':
        await this.move(t.id, ids, MOVES[body.action]);
        break;
      case 'delete':
        await mirror('delete');
        await this.db.query(`DELETE FROM mail_messages WHERE ${scope} AND folder_id IN (SELECT id FROM mail_folders WHERE role = 'trash')`, args);
        break;
      case 'snooze':
        if (!body.until) throw badRequest('Choose when to wake the conversation');
        await this.db.query('UPDATE mail_threads SET snoozed_until = $2 WHERE id = $1', [t.id, body.until]);
        break;
      case 'unsnooze': await this.db.query('UPDATE mail_threads SET snoozed_until = NULL WHERE id = $1', [t.id]); break;
      case 'assign': await this.assign(auth, t, body.userId); break;
      case 'label_add': case 'label_remove': await this.label(auth, t, ids, body.labelId, body.action === 'label_add'); break;
      default: throw badRequest('Unknown action');
    }
    this.events.emit(auth.orgId, 'mail.updated', { threadId: publicId });
    return this.detail(auth, publicId);
  }

  // Real (non-demo) mailboxes: the server UID is captured before the local change, and the row gets a temporary negative UID until the mail worker reports the new one
  async serverItems(threadId, accountIds) {
    const rows = await this.db.query(
      `SELECT m.account_id, m.uid, f.path FROM mail_messages m JOIN mail_folders f ON f.id = m.folder_id JOIN mail_accounts a ON a.id = m.account_id
       WHERE m.thread_id = $1 AND m.account_id = ANY($2::bigint[]) AND m.uid > 0 AND NOT COALESCE((a.settings->>'demo')::boolean, false)`, [threadId, accountIds]);
    const items = new Map();
    for (const r of rows) {
      const key = `${r.account_id}|${r.path}`;
      const item = items.get(key) || { accountId: r.account_id, path: r.path, uids: [] };
      item.uids.push(Number(r.uid));
      items.set(key, item);
    }
    return [...items.values()];
  }

  async move(threadId, accountIds, role) {
    const items = await this.serverItems(threadId, accountIds);
    const accounts = await this.db.query('SELECT DISTINCT account_id FROM mail_messages WHERE thread_id = $1 AND account_id = ANY($2::bigint[])', [threadId, accountIds]);
    const targets = {};
    for (const { account_id: accountId } of accounts) {
      const folder = await this.db.one('SELECT id, path FROM mail_folders WHERE account_id = $1 AND role = $2', [accountId, role]);
      if (!folder) continue;
      targets[accountId] = folder.path;
      const real = items.some((i) => i.accountId === accountId);
      await this.db.query(`UPDATE mail_messages SET folder_id = $3${real ? ', uid = CASE WHEN uid > 0 THEN -uid - 1000000000000 ELSE uid END' : ''} WHERE thread_id = $1 AND account_id = $2`, [threadId, accountId, folder.id]);
    }
    const moves = items.filter((i) => targets[i.accountId] && targets[i.accountId] !== i.path).map((i) => ({ ...i, targetPath: targets[i.accountId] }));
    if (moves.length) await this.queue.send('mailCommand', { op: 'move', items: moves });
  }

  async mirror(threadId, accountIds, op) {
    const items = await this.serverItems(threadId, accountIds);
    if (items.length) await this.queue.send('mailCommand', { op, items });
  }

  async assign(auth, thread, userPublicId) {
    let userId = null;
    if (userPublicId) {
      const u = await this.db.one('SELECT u.id FROM users u JOIN memberships m ON m.user_id = u.id WHERE u.public_id = $1 AND m.org_id = $2', [userPublicId, auth.orgId]);
      if (!u) throw notFound('Member');
      userId = u.id;
    }
    await this.db.query('UPDATE mail_threads SET assigned_to = $2 WHERE id = $1', [thread.id, userId]);
    if (userId && userId !== auth.userId) await this.inbox.push(auth.orgId, [userId], 'mail_assigned', { title: 'Conversation assigned to you', text: thread.subject_norm, threadId: thread.public_id });
  }

  async label(auth, thread, accountIds, labelPublicId, add) {
    const l = await this.db.one('SELECT id FROM mail_labels WHERE org_id = $1 AND public_id = $2', [auth.orgId, labelPublicId]);
    if (!l) throw notFound('Label');
    const msgs = await this.db.query('SELECT id FROM mail_messages WHERE thread_id = $1 AND account_id = ANY($2::bigint[])', [thread.id, accountIds]);
    for (const m of msgs) {
      if (add) await this.db.query('INSERT INTO mail_message_labels (message_id, label_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [m.id, l.id]);
      else await this.db.query('DELETE FROM mail_message_labels WHERE message_id = $1 AND label_id = $2', [m.id, l.id]);
    }
  }

  async addNote(auth, publicId, body) {
    const { t } = await this.threadRow(auth, publicId);
    await this.db.insertRow('mail_notes', { threadId: t.id, userId: auth.userId, body });
    return this.detail(auth, publicId);
  }

  async counts(auth) {
    const ids = await this.visibleAccountIds(auth);
    if (!ids.length) return { folders: {}, assignedToMe: 0, drafts: 0 };
    const rows = await this.db.query(
      `SELECT f.role, count(*) FILTER (WHERE NOT m.is_read)::int AS unread FROM mail_messages m JOIN mail_folders f ON f.id = m.folder_id WHERE m.account_id = ANY($1::bigint[]) AND f.role IS NOT NULL GROUP BY f.role`, [ids]);
    const mine = await this.db.one(
      `SELECT count(DISTINCT t.id)::int AS n FROM mail_threads t JOIN mail_messages m ON m.thread_id = t.id WHERE t.assigned_to = $1 AND NOT m.is_read AND m.account_id = ANY($2::bigint[])`, [auth.userId, ids]);
    const drafts = await this.db.one('SELECT count(*)::int AS n FROM mail_drafts WHERE org_id = $1 AND user_id = $2', [auth.orgId, auth.userId]);
    return { folders: Object.fromEntries(rows.map((r) => [r.role, r.unread])), assignedToMe: mine.n, drafts: drafts.n };
  }

  async wakeSnoozed() {
    const rows = await this.db.query('UPDATE mail_threads SET snoozed_until = NULL WHERE snoozed_until <= now() RETURNING id, org_id, assigned_to, public_id, subject_norm');
    for (const t of rows) {
      await this.db.query('UPDATE mail_messages SET is_read = false WHERE thread_id = $1 AND id = (SELECT max(id) FROM mail_messages WHERE thread_id = $1)', [t.id]);
      if (t.assigned_to) await this.inbox.push(t.org_id, [t.assigned_to], 'mail_snooze', { title: 'Snoozed conversation is back', text: t.subject_norm, threadId: t.public_id });
    }
  }
}

module.exports = { MailThreadsService, FOLDER_ROLES };

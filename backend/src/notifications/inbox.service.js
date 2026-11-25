const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { EventsService } = require('../events/events.service');
const { offsetResult, limitOffset } = require('../common/pagination');

@Injectable()
@Dependencies(DatabaseService, EventsService)
class InboxService {
  constructor(db, events) {
    this.db = db;
    this.events = events;
  }

  async push(orgId, userIds, type, payload) {
    if (!userIds.length) return;
    await this.db.query(
      'INSERT INTO inbox_notifications (user_id, org_id, type, payload) SELECT u, $1, $2, $3 FROM unnest($4::bigint[]) AS u', [orgId, type, JSON.stringify(payload), userIds]);
    this.events.emit(orgId, 'inbox', { userIds });
  }

  async orgMemberIds(orgId) {
    return (await this.db.query('SELECT user_id FROM memberships WHERE org_id = $1', [orgId])).map((r) => r.user_id);
  }

  async list(auth, q) {
    const total = (await this.db.one('SELECT count(*)::int AS n FROM inbox_notifications WHERE user_id = $1 AND org_id = $2', [auth.userId, auth.orgId])).n;
    const unread = (await this.db.one('SELECT count(*)::int AS n FROM inbox_notifications WHERE user_id = $1 AND org_id = $2 AND read_at IS NULL', [auth.userId, auth.orgId])).n;
    const rows = await this.db.query(
      `SELECT id, type, payload, read_at, created_at FROM inbox_notifications WHERE user_id = $1 AND org_id = $2
       ORDER BY created_at DESC, id DESC ${limitOffset(q)}`, [auth.userId, auth.orgId]);
    const out = offsetResult(rows.map((r) => ({ id: r.id, type: r.type, payload: r.payload, read: !!r.read_at, createdAt: r.created_at })), q, total);
    out.meta.unread = unread;
    return out;
  }

  async markRead(auth, ids) {
    await this.db.query(
      `UPDATE inbox_notifications SET read_at = now() WHERE user_id = $1 AND org_id = $2 AND read_at IS NULL ${ids ? 'AND id = ANY($3::bigint[])' : ''}`,
      ids ? [auth.userId, auth.orgId, ids] : [auth.userId, auth.orgId]);
    return { ok: true };
  }
}

module.exports = { InboxService };

const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { Where, camelAll } = require('../common/sql');
const { decodeCursor, keysetResult } = require('../common/pagination');
const { logger } = require('../common/logger');

@Injectable()
@Dependencies(DatabaseService)
class AuditService {
  constructor(db) {
    this.db = db;
  }

  log(auth, action, entityType, entityId, meta) {
    const impersonator = auth?.impersonatorId ? { impersonatedBy: auth.impersonatorId } : {};
    return this.db.insertRow('audit_logs', {
      orgId: auth?.orgId ?? null, actorId: auth?.userId ?? null, action,
      entityType: entityType ?? null, entityId: entityId ? String(entityId) : null,
      ip: auth?.ip ?? null, meta: { ...(meta || {}), ...impersonator },
    }).catch((err) => logger.warn({ err }, 'audit log failed'));
  }

  filters(orgId, q) {
    const w = new Where().add('a.org_id = ?', orgId);
    w.addIf(q.action, 'a.action LIKE ?', (v) => `${v}%`);
    w.addIf(q.entityType, 'a.entity_type = ?');
    w.addIf(q.from, 'a.created_at >= ?');
    w.addIf(q.to, 'a.created_at <= ?');
    return w;
  }

  async list(orgId, q) {
    const w = this.filters(orgId, q);
    const cur = decodeCursor(q.cursor);
    if (cur) w.add('(a.created_at, a.id) < (?::timestamptz, ?::bigint)', cur.sortValue, cur.id);
    const rows = await this.db.query(
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.ip, a.meta, a.created_at, u.name AS actor_name, u.email AS actor_email
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ${w.sql}
       ORDER BY a.created_at DESC, a.id DESC LIMIT ${q.limit + 1}`,
      w.params,
    );
    return keysetResult(camelAll(rows), q.limit, 'createdAt');
  }

  async exportCsv(orgId, q) {
    const w = this.filters(orgId, q);
    const rows = await this.db.query(
      `SELECT a.created_at, u.email AS actor, a.action, a.entity_type, a.entity_id, a.ip, a.meta::text AS meta
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ${w.sql} ORDER BY a.created_at DESC LIMIT 10000`,
      w.params,
    );
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = rows.map((r) => [r.created_at.toISOString(), r.actor, r.action, r.entity_type, r.entity_id, r.ip, r.meta].map(esc).join(','));
    return ['time,actor,action,entityType,entityId,ip,meta', ...lines].join('\n');
  }
}

module.exports = { AuditService };

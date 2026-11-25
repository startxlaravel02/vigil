const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { EventsService } = require('../events/events.service');
const { Where, camelAll } = require('../common/sql');
const { offsetResult, limitOffset, orderBy } = require('../common/pagination');
const { notFound, conflict } = require('../common/errors');
const { internalId } = require('../common/ids');

const SORT = { startedAt: 'i.started_at', severity: 'i.severity', duration: 'i.duration_sec', monitor: 'm.name' };
const SELECT = `
SELECT i.id, i.public_id, i.state, i.severity, i.started_at, i.acknowledged_at, i.resolved_at, i.duration_sec, i.cause, i.suppressed,
  m.public_id AS monitor_id, m.name AS monitor_name, m.type AS monitor_type,
  ack.name AS acknowledged_by, asg.public_id AS assignee_id, asg.name AS assignee_name
FROM incidents i JOIN monitors m ON m.id = i.monitor_id
LEFT JOIN users ack ON ack.id = i.acknowledged_by LEFT JOIN users asg ON asg.id = i.assigned_to`;

const dto = (r) => ({
  id: r.public_id, state: r.state, severity: r.severity, startedAt: r.started_at, acknowledgedAt: r.acknowledged_at, resolvedAt: r.resolved_at,
  durationSec: r.resolved_at ? r.duration_sec : Math.round((Date.now() - new Date(r.started_at)) / 1000), cause: r.cause, suppressed: r.suppressed,
  monitorId: r.monitor_id, monitorName: r.monitor_name, monitorType: r.monitor_type, acknowledgedBy: r.acknowledged_by,
  assigneeId: r.assignee_id, assigneeName: r.assignee_name,
});

@Injectable()
@Dependencies(DatabaseService, AuditService, EventsService)
class IncidentsApiService {
  constructor(db, audit, events) {
    Object.assign(this, { db, audit, events });
  }

  async list(auth, q) {
    const w = new Where().add('i.org_id = ?', auth.orgId);
    if (auth.projectScope) w.add('m.project_id = ANY(?::bigint[])', auth.projectScope);
    if (q.status === 'open') w.add("i.state = 'open'");
    else if (q.status === 'acknowledged') w.add("i.state = 'acknowledged'");
    else if (q.status === 'resolved') w.add("i.state = 'resolved'");
    else if (q.status === 'active') w.add("i.state <> 'resolved'");
    w.addIf(q.severity, 'i.severity = ?');
    w.addIf(q.monitorId, 'm.public_id = ?');
    w.addIf(q.from, 'i.started_at >= ?');
    w.addIf(q.to, 'i.started_at <= ?');
    w.addIf(q.q, 'm.name ILIKE ?', (v) => `%${v}%`);
    const total = (await this.db.one(`SELECT count(*)::int AS n FROM incidents i JOIN monitors m ON m.id = i.monitor_id ${w.sql}`, w.params)).n;
    const rows = await this.db.query(`${SELECT} ${w.sql} ${orderBy(q.sort, SORT, '-startedAt')}, i.id DESC ${limitOffset(q)}`, w.params);
    return offsetResult(rows.map(dto), q, total);
  }

  async row(auth, publicId) {
    const r = await this.db.one(`${SELECT} WHERE i.org_id = $1 AND i.public_id = $2`, [auth.orgId, publicId]);
    if (!r) throw notFound('Incident');
    return r;
  }

  async get(auth, publicId) {
    const r = await this.row(auth, publicId);
    const events = await this.db.query(
      `SELECT e.id, e.type, e.body, e.meta, e.created_at, u.name AS actor FROM incident_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.incident_id = $1 ORDER BY e.created_at, e.id`, [r.id]);
    const trigger = (await this.db.one('SELECT trigger_result FROM incidents WHERE id = $1', [r.id])).trigger_result;
    return { ...dto(r), trigger, timeline: camelAll(events) };
  }

  async acknowledge(auth, publicId, { via = 'web' } = {}) {
    const r = await this.row(auth, publicId);
    if (r.state === 'resolved') throw conflict('Incident is already resolved');
    if (r.state === 'acknowledged') return this.get(auth, publicId);
    await this.db.query("UPDATE incidents SET state = 'acknowledged', acknowledged_at = now(), acknowledged_by = $2 WHERE id = $1", [r.id, auth.userId]);
    await this.db.insertRow('incident_events', { incidentId: r.id, type: 'acknowledged', actorId: auth.userId, body: `Acknowledged via ${via}` });
    await this.db.query("UPDATE notifications SET status = 'skipped' WHERE incident_id = $1 AND status IN ('pending', 'retry') AND kind IN ('escalation', 'reminder')", [r.id]);
    await this.audit.log(auth, 'incident.acknowledge', 'incident', publicId);
    this.events.emit(auth.orgId, 'incident.updated', { id: publicId, state: 'acknowledged' });
    return this.get(auth, publicId);
  }

  async comment(auth, publicId, body) {
    const r = await this.row(auth, publicId);
    await this.db.insertRow('incident_events', { incidentId: r.id, type: 'comment', actorId: auth.userId, body });
    return this.get(auth, publicId);
  }

  async assign(auth, publicId, userPublicId) {
    const r = await this.row(auth, publicId);
    let userId = null;
    if (userPublicId) {
      userId = await internalId(this.db, 'users', auth.orgId, userPublicId, 'User');
      const member = await this.db.one('SELECT 1 AS ok FROM memberships WHERE org_id = $1 AND user_id = $2', [auth.orgId, userId]);
      if (!member) throw notFound('Member');
    }
    await this.db.query('UPDATE incidents SET assigned_to = $2 WHERE id = $1', [r.id, userId]);
    await this.db.insertRow('incident_events', { incidentId: r.id, type: 'assigned', actorId: auth.userId, body: userId ? 'Assigned' : 'Unassigned', meta: { userId: userPublicId || null } });
    return this.get(auth, publicId);
  }
}

module.exports = { IncidentsApiService };

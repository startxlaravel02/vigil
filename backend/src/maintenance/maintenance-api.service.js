const { Injectable, Dependencies } = require('@nestjs/common');
const parser = require('cron-parser');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { MaintenanceService, isWindowActive } = require('./maintenance.service');
const { notFound, validationFailed } = require('../common/errors');
const { internalId } = require('../common/ids');

const TABLE = { monitor: 'monitors', group: 'monitor_groups', project: 'projects' };

@Injectable()
@Dependencies(DatabaseService, AuditService, MaintenanceService)
class MaintenanceApiService {
  constructor(db, audit, maintenance) {
    Object.assign(this, { db, audit, maintenance });
  }

  dto(r) {
    return {
      id: r.public_id, name: r.name, scopeType: r.scope_type, scopeId: r.scope_public_id, scopeName: r.scope_name,
      startsAt: r.starts_at, endsAt: r.ends_at, cron: r.cron, durationMin: r.duration_min, timezone: r.timezone, active: isWindowActive(r),
    };
  }

  async list(auth) {
    const rows = await this.db.query(
      `SELECT w.*, COALESCE(m.public_id, g.public_id, p.public_id) AS scope_public_id, COALESCE(m.name, g.name, p.name) AS scope_name
       FROM maintenance_windows w
       LEFT JOIN monitors m ON w.scope_type = 'monitor' AND m.id = w.scope_id
       LEFT JOIN monitor_groups g ON w.scope_type = 'group' AND g.id = w.scope_id
       LEFT JOIN projects p ON w.scope_type = 'project' AND p.id = w.scope_id
       WHERE w.org_id = $1 ORDER BY w.starts_at DESC NULLS LAST, w.id DESC`, [auth.orgId]);
    return { data: rows.map((r) => this.dto(r)) };
  }

  validate(body) {
    if (body.cron) {
      try { parser.parseExpression(body.cron); } catch { throw validationFailed([{ path: 'cron', message: 'Invalid cron expression' }]); }
      if (!body.durationMin) throw validationFailed([{ path: 'durationMin', message: 'Recurring windows need a duration' }]);
    } else if (!body.startsAt || !body.endsAt || new Date(body.endsAt) <= new Date(body.startsAt)) {
      throw validationFailed([{ path: 'endsAt', message: 'End must be after start' }]);
    }
  }

  async create(auth, body) {
    this.validate(body);
    const scopeId = await internalId(this.db, TABLE[body.scopeType], auth.orgId, body.scopeId, 'Scope');
    const row = await this.db.insertRow('maintenance_windows', {
      orgId: auth.orgId, name: body.name, scopeType: body.scopeType, scopeId, startsAt: body.cron ? null : body.startsAt, endsAt: body.cron ? null : body.endsAt,
      cron: body.cron || null, durationMin: body.cron ? body.durationMin : null, timezone: body.timezone,
    });
    this.maintenance.invalidate(auth.orgId);
    await this.audit.log(auth, 'maintenance.create', 'maintenance', row.publicId, { name: body.name });
    return (await this.list(auth)).data.find((w) => w.id === row.publicId);
  }

  async remove(auth, publicId) {
    const rows = await this.db.query('DELETE FROM maintenance_windows WHERE org_id = $1 AND public_id = $2 RETURNING id', [auth.orgId, publicId]);
    if (!rows.length) throw notFound('Maintenance window');
    this.maintenance.invalidate(auth.orgId);
    await this.audit.log(auth, 'maintenance.delete', 'maintenance', publicId);
    return { ok: true };
  }
}

module.exports = { MaintenanceApiService };

const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { offsetResult, limitOffset } = require('../common/pagination');
const { notFound, validationFailed, conflict } = require('../common/errors');

const toDto = (r) => ({
  id: r.public_id, name: r.name, steps: r.steps, quietHours: r.quiet_hours, repeatMinutes: r.repeat_minutes, repeatMax: r.repeat_max,
  monitorCount: r.monitor_count, createdAt: r.created_at,
});

@Injectable()
@Dependencies(DatabaseService, AuditService)
class PoliciesService {
  constructor(db, audit) {
    this.db = db;
    this.audit = audit;
  }

  async list(auth, q) {
    const total = (await this.db.one('SELECT count(*)::int AS n FROM alert_policies WHERE org_id = $1', [auth.orgId])).n;
    const rows = await this.db.query(
      `SELECT p.*, (SELECT count(*)::int FROM monitors m WHERE m.policy_id = p.id) AS monitor_count FROM alert_policies p
       WHERE p.org_id = $1 ORDER BY p.created_at, p.id ${limitOffset(q)}`, [auth.orgId]);
    return offsetResult(rows.map(toDto), q, total);
  }

  async row(auth, publicId) {
    const row = await this.db.one('SELECT p.*, 0 AS monitor_count FROM alert_policies p WHERE org_id = $1 AND public_id = $2', [auth.orgId, publicId]);
    if (!row) throw notFound('Policy');
    return row;
  }

  async assertRefs(auth, steps) {
    const channelIds = [...new Set(steps.flatMap((s) => s.channelIds))];
    const userIds = [...new Set(steps.flatMap((s) => s.userIds))];
    if (channelIds.length) {
      const found = await this.db.query('SELECT 1 FROM alert_channels WHERE org_id = $1 AND public_id = ANY($2::uuid[])', [auth.orgId, channelIds]);
      if (found.length !== channelIds.length) throw validationFailed([{ path: 'steps', message: 'One of the channels does not exist' }]);
    }
    if (userIds.length) {
      const found = await this.db.query('SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 AND u.public_id = ANY($2::uuid[])', [auth.orgId, userIds]);
      if (found.length !== userIds.length) throw validationFailed([{ path: 'steps', message: 'One of the users is not a member' }]);
    }
  }

  async create(auth, body) {
    await this.assertRefs(auth, body.steps);
    const row = await this.db.insertRow('alert_policies', {
      orgId: auth.orgId, name: body.name, steps: body.steps, quietHours: body.quietHours ?? null,
      repeatMinutes: body.repeatMinutes ?? null, repeatMax: body.repeatMax ?? 0,
    });
    await this.audit.log(auth, 'policy.create', 'policy', row.publicId, { name: body.name });
    return toDto(await this.row(auth, row.publicId));
  }

  async update(auth, publicId, body) {
    const row = await this.row(auth, publicId);
    if (body.steps) await this.assertRefs(auth, body.steps);
    await this.db.updateRow('alert_policies', { id: row.id }, {
      name: body.name, steps: body.steps, quietHours: body.quietHours, repeatMinutes: body.repeatMinutes, repeatMax: body.repeatMax,
    });
    await this.audit.log(auth, 'policy.update', 'policy', publicId);
    return toDto(await this.row(auth, publicId));
  }

  async remove(auth, publicId) {
    const row = await this.row(auth, publicId);
    const used = await this.db.one('SELECT count(*)::int AS n FROM monitors WHERE policy_id = $1', [row.id]);
    if (used.n) throw conflict(`${used.n} monitor(s) still use this policy. Move them to another policy first.`);
    await this.db.query('DELETE FROM alert_policies WHERE id = $1', [row.id]);
    await this.audit.log(auth, 'policy.delete', 'policy', publicId);
    return { ok: true };
  }
}

module.exports = { PoliciesService };

const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { QueueService } = require('../queue/queue.service');
const { ProcessHeartbeatService } = require('../health/process-heartbeat.service');
const { BillingService } = require('../billing/billing.service');
const { signAccess } = require('../auth/tokens');
const { Where, camelAll } = require('../common/sql');
const { offsetResult } = require('../common/pagination');
const { notFound, badRequest } = require('../common/errors');

const orgDto = (r) => ({
  id: r.public_id, name: r.name, slug: r.slug, plan: r.plan_code, billingStatus: r.billing_status, graceUntil: r.grace_until, members: r.members, monitors: r.monitors,
  isSystem: r.is_system, deletionScheduledAt: r.deletion_scheduled_at, createdAt: r.created_at,
});
const userDto = (r) => ({
  id: r.public_id, email: r.email, name: r.name, status: r.status, isStaff: r.is_staff, totpEnabled: r.totp_enabled, orgs: r.orgs, lastLoginAt: r.last_login_at, createdAt: r.created_at,
});

@Injectable()
@Dependencies(DatabaseService, AuditService, QueueService, ProcessHeartbeatService, BillingService)
class AdminService {
  constructor(db, audit, queue, fleet, billing) {
    Object.assign(this, { db, audit, queue, fleet, billing });
  }

  async overview() {
    const one = (sql) => this.db.one(sql);
    const [orgs, users, monitors, incidents, signups, byPlan] = await Promise.all([
      one('SELECT count(*)::int AS n FROM organizations WHERE is_system = false'),
      one("SELECT count(*)::int AS n FROM users WHERE status = 'active'"),
      one('SELECT count(*)::int AS n FROM monitors WHERE is_system = false'),
      one("SELECT count(*)::int AS n FROM incidents WHERE state <> 'resolved'"),
      this.db.query("SELECT date_trunc('day', created_at)::date::text AS day, count(*)::int AS n FROM organizations WHERE created_at > now() - interval '30 days' AND is_system = false GROUP BY 1 ORDER BY 1"),
      this.db.query('SELECT p.code, count(o.id)::int AS n FROM plans p LEFT JOIN organizations o ON o.plan_id = p.id AND NOT o.is_system GROUP BY p.code, p.sort_order ORDER BY p.sort_order'),
    ]);
    return { organizations: orgs.n, users: users.n, monitors: monitors.n, openIncidents: incidents.n, signups, byPlan };
  }

  async orgs(q) {
    const w = new Where();
    if (q.q) w.add('(o.name ILIKE ? OR o.slug ILIKE ?)', `%${q.q}%`, `%${q.q}%`);
    w.addIf(q.plan, 'p.code = ?');
    const base = `FROM organizations o JOIN plans p ON p.id = o.plan_id ${w.sql}`;
    const total = (await this.db.one(`SELECT count(*)::int AS n ${base}`, w.params)).n;
    const rows = await this.db.query(
      `SELECT o.*, p.code AS plan_code, (SELECT count(*)::int FROM memberships m WHERE m.org_id = o.id) AS members, (SELECT count(*)::int FROM monitors m WHERE m.org_id = o.id AND NOT m.is_system) AS monitors
       ${base} ORDER BY o.created_at DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`, w.params);
    return offsetResult(rows.map(orgDto), q, total);
  }

  async org(publicId) {
    const o = await this.db.one(
      `SELECT o.*, p.code AS plan_code, (SELECT count(*)::int FROM memberships m WHERE m.org_id = o.id) AS members, (SELECT count(*)::int FROM monitors m WHERE m.org_id = o.id AND NOT m.is_system) AS monitors
       FROM organizations o JOIN plans p ON p.id = o.plan_id WHERE o.public_id = $1`, [publicId]);
    if (!o) throw notFound('Organisation');
    const members = await this.db.query('SELECT u.public_id, u.email, u.name, m.role FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 ORDER BY m.created_at', [o.id]);
    return { ...orgDto(o), members: members.map((m) => ({ id: m.public_id, email: m.email, name: m.name, role: m.role })) };
  }

  async updateOrg(auth, publicId, body) {
    const o = await this.db.one('SELECT id FROM organizations WHERE public_id = $1', [publicId]);
    if (!o) throw notFound('Organisation');
    if (body.plan) {
      const plan = await this.db.one('SELECT id FROM plans WHERE code = $1', [body.plan]);
      if (!plan) throw badRequest('Unknown plan');
      await this.billing.assign(o.id, plan.id, 'manual');
    }
    if (body.billingStatus || body.graceUntil !== undefined) {
      await this.db.query('UPDATE organizations SET billing_status = COALESCE($2, billing_status), grace_until = CASE WHEN $3::boolean THEN $4::timestamptz ELSE grace_until END WHERE id = $1',
        [o.id, body.billingStatus || null, body.graceUntil !== undefined, body.graceUntil || null]);
    }
    await this.audit.log(auth, 'admin.org_update', 'organization', publicId, body);
    return this.org(publicId);
  }

  async users(q) {
    const w = new Where();
    if (q.q) w.add('(u.email ILIKE ? OR u.name ILIKE ?)', `%${q.q}%`, `%${q.q}%`);
    const base = `FROM users u ${w.sql}`;
    const total = (await this.db.one(`SELECT count(*)::int AS n ${base}`, w.params)).n;
    const rows = await this.db.query(
      `SELECT u.*, (SELECT count(*)::int FROM memberships m WHERE m.user_id = u.id) AS orgs ${base} ORDER BY u.created_at DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`, w.params);
    return offsetResult(rows.map(userDto), q, total);
  }

  async updateUser(auth, publicId, body) {
    const u = await this.db.one('SELECT id FROM users WHERE public_id = $1', [publicId]);
    if (!u) throw notFound('User');
    if (publicId === auth.userPublicId || u.id === auth.userId) throw badRequest('You cannot change your own staff access or status');
    await this.db.updateRow('users', { id: u.id }, { status: body.status, isStaff: body.isStaff });
    if (body.status === 'suspended') await this.db.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [u.id]);
    await this.audit.log(auth, 'admin.user_update', 'user', publicId, body);
    return { ok: true };
  }

  // Staff keep their own identity; the token carries the target organisation and an "imp" claim that every audit entry records
  async impersonate(auth, orgPublicId) {
    const o = await this.db.one('SELECT id, public_id, name FROM organizations WHERE public_id = $1', [orgPublicId]);
    if (!o) throw notFound('Organisation');
    await this.audit.log({ ...auth, orgId: o.id }, 'admin.impersonate', 'organization', orgPublicId, { staffId: auth.userId });
    return { accessToken: signAccess({ uid: auth.userId, sid: auth.sessionId, imp: auth.userId, org: o.id }), orgId: o.public_id, orgName: o.name, expiresIn: 900 };
  }

  async plans() {
    return { data: camelAll(await this.db.query('SELECT * FROM plans ORDER BY sort_order')) };
  }

  async updatePlan(auth, code, body) {
    const patch = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
    if (!Object.keys(patch).length) throw badRequest('Nothing to update');
    const rows = await this.db.query('SELECT id FROM plans WHERE code = $1', [code]);
    if (!rows.length) throw notFound('Plan');
    await this.db.updateRow('plans', { code }, patch);
    await this.audit.log(auth, 'admin.plan_update', 'plan', code, patch);
    return this.plans();
  }

  async flags() {
    return { data: camelAll(await this.db.query('SELECT key, enabled, description FROM feature_flags ORDER BY key')) };
  }

  async setFlag(auth, key, enabled) {
    const rows = await this.db.query('UPDATE feature_flags SET enabled = $2 WHERE key = $1 RETURNING key', [key, enabled]);
    if (!rows.length) throw notFound('Flag');
    await this.audit.log(auth, 'admin.flag', 'flag', key, { enabled });
    return this.flags();
  }

  async settings() {
    const rows = await this.db.query('SELECT key, value FROM system_settings');
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  async setSetting(auth, key, value) {
    await this.db.query('INSERT INTO system_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2', [key, JSON.stringify(value)]);
    await this.audit.log(auth, 'admin.setting', 'setting', key);
    return this.settings();
  }

  async publicSystem() {
    const s = await this.settings();
    const flags = await this.db.query('SELECT key FROM feature_flags WHERE enabled');
    return { announcement: s.announcement || null, flags: flags.map((f) => f.key) };
  }

  async updateLocation(publicId, patch) {
    const row = await this.db.updateRow('locations', { publicId }, { region: patch.region });
    if (!row) throw notFound('Location');
    return { id: row.publicId, name: row.name, region: row.region };
  }

  async system() {
    const [fleet, queues, db] = await Promise.all([
      this.fleet.fleet(),
      this.queue.depth().catch(() => ({})),
      this.db.one("SELECT pg_database_size(current_database())::float / 1048576 AS size_mb, (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database()) AS connections"),
    ]);
    return {
      processes: fleet.map((p) => ({ id: p.process_id, role: p.role, info: p.info, ageSec: p.age_sec, healthy: p.age_sec < 30 })), queues,
      database: { sizeMb: Math.round(db.size_mb), connections: db.connections },
    };
  }
}

module.exports = { AdminService };

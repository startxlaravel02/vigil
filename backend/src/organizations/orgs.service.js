const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { conflict, forbidden, notFound } = require('../common/errors');
const { encryptJson } = require('../common/crypto');

const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'workspace';

@Injectable()
@Dependencies(DatabaseService, AuditService)
class OrgsService {
  constructor(db, audit) {
    this.db = db;
    this.audit = audit;
  }

  async uniqueSlug(base) {
    const slug = slugify(base);
    const taken = await this.db.one('SELECT 1 AS t FROM organizations WHERE slug = $1', [slug]);
    return taken ? `${slug}-${Math.random().toString(36).slice(2, 7)}` : slug;
  }

  toDto(r) {
    return {
      id: r.public_id, name: r.name, slug: r.slug, role: r.role, timezone: r.timezone, enforce2fa: r.enforce_2fa,
      billingStatus: r.billing_status, plan: { code: r.plan_code, name: r.plan_name },
      deletionScheduledAt: r.deletion_scheduled_at, createdAt: r.created_at,
    };
  }

  async listForUser(userId) {
    const rows = await this.db.query(
      `SELECT o.*, m.role, p.code AS plan_code, p.name AS plan_name FROM memberships m
       JOIN organizations o ON o.id = m.org_id JOIN plans p ON p.id = o.plan_id
       WHERE m.user_id = $1 AND o.deleted_at IS NULL ORDER BY o.name`, [userId]);
    return rows.map((r) => this.toDto(r));
  }

  // Defaults make a new workspace useful immediately: an email channel to the owner and a policy that uses it
  async create(user, name, runner = this.db) {
    const plan = await runner.one("SELECT id FROM plans WHERE code = 'free'");
    const org = await runner.insertRow('organizations', { name, slug: await this.uniqueSlug(name), planId: plan.id, timezone: user.timezone || 'UTC' });
    await runner.insertRow('memberships', { orgId: org.id, userId: user.id, role: 'owner' });
    const channel = await runner.insertRow('alert_channels', {
      orgId: org.id, type: 'email', name: 'Email (owner)', configEnc: encryptJson({ to: [user.email] }), verified: true,
    });
    await runner.insertRow('alert_policies', {
      orgId: org.id, name: 'Default policy', steps: [{ delayMin: 0, channelIds: [channel.publicId || channel.id], userIds: [] }], repeatMax: 0,
    });
    return org;
  }

  async createForUser(auth, user, name) {
    const org = await this.create(user, name);
    await this.audit.log({ ...auth, orgId: org.id }, 'org.create', 'organization', org.publicId);
    return (await this.listForUser(user.id)).find((o) => o.id === org.publicId);
  }

  async requireMembership(userId, orgPublicId, minRole = 'viewer') {
    const row = await this.db.one(
      `SELECT o.*, m.role, p.code AS plan_code, p.name AS plan_name FROM organizations o
       JOIN memberships m ON m.org_id = o.id AND m.user_id = $1 JOIN plans p ON p.id = o.plan_id
       WHERE o.public_id = $2 AND o.deleted_at IS NULL`, [userId, orgPublicId]);
    if (!row) throw notFound('Organisation');
    const rank = { viewer: 1, member: 2, admin: 3, owner: 4 };
    if (rank[row.role] < rank[minRole]) throw forbidden();
    return row;
  }

  async get(auth, orgPublicId) {
    return this.toDto(await this.requireMembership(auth.userId, orgPublicId));
  }

  async update(auth, orgPublicId, patch) {
    const org = await this.requireMembership(auth.userId, orgPublicId, 'admin');
    const changes = { name: patch.name, timezone: patch.timezone, enforce2fa: patch.enforce2fa };
    await this.db.updateRow('organizations', { id: org.id }, changes);
    await this.audit.log({ ...auth, orgId: org.id }, 'org.update', 'organization', orgPublicId, patch);
    return this.get(auth, orgPublicId);
  }

  async scheduleDeletion(auth, orgPublicId) {
    const org = await this.requireMembership(auth.userId, orgPublicId, 'owner');
    if (org.is_system) throw conflict('The system organisation cannot be deleted');
    await this.db.query("UPDATE organizations SET deletion_scheduled_at = now() + interval '7 days' WHERE id = $1", [org.id]);
    await this.audit.log({ ...auth, orgId: org.id }, 'org.delete_scheduled', 'organization', orgPublicId);
    return this.get(auth, orgPublicId);
  }

  async cancelDeletion(auth, orgPublicId) {
    const org = await this.requireMembership(auth.userId, orgPublicId, 'owner');
    await this.db.query('UPDATE organizations SET deletion_scheduled_at = NULL WHERE id = $1', [org.id]);
    await this.audit.log({ ...auth, orgId: org.id }, 'org.delete_cancelled', 'organization', orgPublicId);
    return this.get(auth, orgPublicId);
  }

  async purgeDue() {
    const due = await this.db.query('SELECT id FROM organizations WHERE deletion_scheduled_at < now() AND is_system = false');
    for (const { id } of due) {
      const ids = (await this.db.query('SELECT id FROM monitors WHERE org_id = $1', [id])).map((r) => r.id);
      for (const table of ['check_results', 'metric_samples', 'rollups_hourly', 'rollups_daily', 'rum_minutes']) {
        if (ids.length) await this.db.query(`DELETE FROM ${table} WHERE monitor_id = ANY($1)`, [ids]);
      }
      await this.db.query('DELETE FROM organizations WHERE id = $1', [id]);
    }
    return due.length;
  }
}

module.exports = { OrgsService };

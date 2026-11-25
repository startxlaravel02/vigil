const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { Where } = require('../common/sql');
const { offsetResult, limitOffset, orderBy } = require('../common/pagination');
const { internalId } = require('../common/ids');
const { conflict, notFound } = require('../common/errors');

const SORT = { name: 'p.name', createdAt: 'p.created_at', monitors: 'monitor_count' };
const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'project';

const toDto = (r) => ({
  id: r.public_id, name: r.name, slug: r.slug, defaultPolicyId: r.policy_public_id || null,
  monitorCount: r.monitor_count ?? 0, createdAt: r.created_at,
});

@Injectable()
@Dependencies(DatabaseService, AuditService)
class ProjectsService {
  constructor(db, audit) {
    this.db = db;
    this.audit = audit;
  }

  select(extraWhere) {
    return `SELECT p.*, pol.public_id AS policy_public_id,
              (SELECT count(*)::int FROM monitors m WHERE m.project_id = p.id) AS monitor_count
            FROM projects p LEFT JOIN alert_policies pol ON pol.id = p.default_policy_id ${extraWhere}`;
  }

  async list(auth, q) {
    const w = new Where().add('p.org_id = ?', auth.orgId);
    if (auth.projectScope) w.add('p.id = ANY(?::bigint[])', auth.projectScope);
    w.addIf(q.q, 'p.name ILIKE ?', (v) => `%${v}%`);
    const total = (await this.db.one(`SELECT count(*)::int AS n FROM projects p ${w.sql}`, w.params)).n;
    const rows = await this.db.query(`${this.select(w.sql)} ${orderBy(q.sort, SORT, 'name')}, p.id ${limitOffset(q)}`, w.params);
    return offsetResult(rows.map(toDto), q, total);
  }

  async get(auth, publicId) {
    const row = await this.db.one(this.select('WHERE p.org_id = $1 AND p.public_id = $2'), [auth.orgId, publicId]);
    if (!row || (auth.projectScope && !auth.projectScope.includes(row.id))) throw notFound('Project');
    return toDto(row);
  }

  async uniqueSlug(orgId, name) {
    const base = slugify(name);
    const taken = await this.db.one('SELECT 1 AS t FROM projects WHERE org_id = $1 AND slug = $2', [orgId, base]);
    return taken ? `${base}-${Math.random().toString(36).slice(2, 6)}` : base;
  }

  async policyId(orgId, publicId) {
    return publicId ? internalId(this.db, 'alert_policies', orgId, publicId, 'Alert policy') : null;
  }

  async create(auth, body) {
    const defaultPolicyId = await this.policyId(auth.orgId, body.defaultPolicyId)
      ?? (await this.db.one('SELECT id FROM alert_policies WHERE org_id = $1 ORDER BY id LIMIT 1', [auth.orgId]))?.id ?? null;
    const row = await this.db.insertRow('projects', { orgId: auth.orgId, name: body.name, slug: await this.uniqueSlug(auth.orgId, body.name), defaultPolicyId });
    await this.audit.log(auth, 'project.create', 'project', row.publicId, { name: body.name });
    return this.get(auth, row.publicId);
  }

  async update(auth, publicId, body) {
    const id = await internalId(this.db, 'projects', auth.orgId, publicId, 'Project');
    const defaultPolicyId = body.defaultPolicyId === undefined ? undefined : await this.policyId(auth.orgId, body.defaultPolicyId);
    await this.db.updateRow('projects', { id }, { name: body.name, defaultPolicyId });
    await this.audit.log(auth, 'project.update', 'project', publicId, body);
    return this.get(auth, publicId);
  }

  async remove(auth, publicId) {
    const id = await internalId(this.db, 'projects', auth.orgId, publicId, 'Project');
    const used = await this.db.one('SELECT 1 AS u FROM status_pages WHERE project_id = $1', [id]);
    if (used) throw conflict('Delete this project\'s status pages first');
    const ids = (await this.db.query('SELECT id FROM monitors WHERE project_id = $1', [id])).map((r) => r.id);
    for (const table of ['check_results', 'metric_samples', 'rollups_hourly', 'rollups_daily', 'rum_minutes']) {
      if (ids.length) await this.db.query(`DELETE FROM ${table} WHERE monitor_id = ANY($1)`, [ids]);
    }
    await this.db.query('DELETE FROM projects WHERE id = $1', [id]);
    await this.audit.log(auth, 'project.delete', 'project', publicId);
    return { ok: true };
  }
}

module.exports = { ProjectsService };

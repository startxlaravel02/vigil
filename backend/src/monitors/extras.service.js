const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { internalId } = require('../common/ids');
const { notFound } = require('../common/errors');

const group = (r) => ({ id: r.public_id, name: r.name, projectId: r.project_public_id, badgePublic: r.badge_public, monitorCount: r.monitor_count });
const template = (r) => ({ id: r.public_id, name: r.name, type: r.type, settings: r.settings });
const view = (r) => ({ id: r.public_id, scope: r.scope, name: r.name, filters: r.filters });

@Injectable()
@Dependencies(DatabaseService, AuditService)
class MonitorExtrasService {
  constructor(db, audit) {
    Object.assign(this, { db, audit });
  }

  async groups(auth, projectId) {
    const rows = await this.db.query(
      `SELECT g.public_id, g.name, g.badge_public, p.public_id AS project_public_id, (SELECT count(*)::int FROM monitors m WHERE m.group_id = g.id) AS monitor_count
       FROM monitor_groups g JOIN projects p ON p.id = g.project_id WHERE g.org_id = $1 AND ($2::uuid IS NULL OR p.public_id = $2) ORDER BY g.name`, [auth.orgId, projectId || null]);
    return { data: rows.map(group) };
  }

  async createGroup(auth, body) {
    const projectId = await internalId(this.db, 'projects', auth.orgId, body.projectId, 'Project');
    const row = await this.db.insertRow('monitor_groups', { orgId: auth.orgId, projectId, name: body.name, badgePublic: body.badgePublic ?? false });
    await this.audit.log(auth, 'group.create', 'group', row.publicId, { name: body.name });
    return this.oneGroup(auth, row.publicId);
  }

  async oneGroup(auth, publicId) {
    const rows = (await this.groups(auth)).data.filter((g) => g.id === publicId);
    if (!rows.length) throw notFound('Group');
    return rows[0];
  }

  async updateGroup(auth, publicId, body) {
    const id = await internalId(this.db, 'monitor_groups', auth.orgId, publicId, 'Group');
    await this.db.updateRow('monitor_groups', { id }, { name: body.name, badgePublic: body.badgePublic });
    return this.oneGroup(auth, publicId);
  }

  async removeGroup(auth, publicId) {
    const id = await internalId(this.db, 'monitor_groups', auth.orgId, publicId, 'Group');
    await this.db.query('UPDATE monitors SET group_id = NULL WHERE group_id = $1', [id]);
    await this.db.query('DELETE FROM monitor_groups WHERE id = $1', [id]);
    await this.audit.log(auth, 'group.delete', 'group', publicId);
    return { ok: true };
  }

  async templates(auth) {
    const rows = await this.db.query('SELECT * FROM monitor_templates WHERE org_id = $1 ORDER BY name', [auth.orgId]);
    return { data: rows.map(template) };
  }

  async createTemplate(auth, body) {
    const row = await this.db.insertRow('monitor_templates', { orgId: auth.orgId, name: body.name, type: body.type, settings: body.settings });
    return template(await this.db.one('SELECT * FROM monitor_templates WHERE id = $1', [row.id]));
  }

  async removeTemplate(auth, publicId) {
    const rows = await this.db.query('DELETE FROM monitor_templates WHERE org_id = $1 AND public_id = $2 RETURNING id', [auth.orgId, publicId]);
    if (!rows.length) throw notFound('Template');
    return { ok: true };
  }

  async views(auth, scope) {
    const rows = await this.db.query('SELECT * FROM saved_views WHERE org_id = $1 AND user_id = $2 AND ($3::text IS NULL OR scope = $3) ORDER BY name', [auth.orgId, auth.userId, scope || null]);
    return { data: rows.map(view) };
  }

  async createView(auth, body) {
    const row = await this.db.insertRow('saved_views', { orgId: auth.orgId, userId: auth.userId, scope: body.scope, name: body.name, filters: body.filters });
    return view(await this.db.one('SELECT * FROM saved_views WHERE id = $1', [row.id]));
  }

  async removeView(auth, publicId) {
    const rows = await this.db.query('DELETE FROM saved_views WHERE org_id = $1 AND user_id = $2 AND public_id = $3 RETURNING id', [auth.orgId, auth.userId, publicId]);
    if (!rows.length) throw notFound('View');
    return { ok: true };
  }
}

module.exports = { MonitorExtrasService };

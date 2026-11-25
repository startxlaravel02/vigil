const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { LimitsService } = require('../billing/limits.service');
const { internalId } = require('../common/ids');
const { notFound, conflict } = require('../common/errors');

const dto = (r) => ({
  id: r.public_id, slug: r.slug, name: r.name, description: r.description, customDomain: r.custom_domain, theme: r.theme, published: r.published,
  projectId: r.project_public_id, componentCount: r.component_count, subscriberCount: r.subscriber_count, createdAt: r.created_at,
});

const SELECT = `
SELECT s.*, p.public_id AS project_public_id, (SELECT count(*)::int FROM status_components c WHERE c.page_id = s.id) AS component_count,
  (SELECT count(*)::int FROM status_subscribers x WHERE x.page_id = s.id AND x.verified) AS subscriber_count
FROM status_pages s JOIN projects p ON p.id = s.project_id`;

@Injectable()
@Dependencies(DatabaseService, AuditService, LimitsService)
class StatusPagesService {
  constructor(db, audit, limits) {
    Object.assign(this, { db, audit, limits });
  }

  async list(auth) {
    const rows = await this.db.query(`${SELECT} WHERE s.org_id = $1 ORDER BY s.name`, [auth.orgId]);
    return { data: rows.map(dto) };
  }

  async row(auth, publicId) {
    const r = await this.db.one(`${SELECT} WHERE s.org_id = $1 AND s.public_id = $2`, [auth.orgId, publicId]);
    if (!r) throw notFound('Status page');
    return r;
  }

  async get(auth, publicId) {
    const r = await this.row(auth, publicId);
    const components = await this.db.query(
      `SELECT c.public_id, c.name, c.description, c.position, m.public_id AS monitor_id, g.public_id AS group_id
       FROM status_components c LEFT JOIN monitors m ON m.id = c.monitor_id LEFT JOIN monitor_groups g ON g.id = c.group_id WHERE c.page_id = $1 ORDER BY c.position, c.id`, [r.id]);
    return { ...dto(r), components: components.map((c) => ({ id: c.public_id, name: c.name, description: c.description, monitorId: c.monitor_id, groupId: c.group_id })) };
  }

  async assertUnique(slug, domain, selfId) {
    const clash = await this.db.one('SELECT id FROM status_pages WHERE (slug = $1 OR ($2::text IS NOT NULL AND custom_domain = $2)) AND id <> $3', [slug, domain || null, selfId || 0]);
    if (clash) throw conflict('That slug or custom domain is already in use');
  }

  async create(auth, body) {
    await this.limits.assertCan(auth.orgId, 'statusPages');
    await this.assertUnique(body.slug, body.customDomain);
    const projectId = await internalId(this.db, 'projects', auth.orgId, body.projectId, 'Project');
    const row = await this.db.insertRow('status_pages', {
      orgId: auth.orgId, projectId, slug: body.slug, name: body.name, description: body.description ?? null,
      customDomain: body.customDomain || null, theme: body.theme || {}, published: body.published ?? true,
    });
    if (body.components) await this.setComponents(auth, row.publicId, body.components);
    await this.audit.log(auth, 'status_page.create', 'status_page', row.publicId, { slug: body.slug });
    return this.get(auth, row.publicId);
  }

  async update(auth, publicId, body) {
    const r = await this.row(auth, publicId);
    if (body.slug || body.customDomain) await this.assertUnique(body.slug || r.slug, body.customDomain ?? null, r.id);
    await this.db.updateRow('status_pages', { id: r.id }, {
      slug: body.slug, name: body.name, description: body.description, customDomain: body.customDomain === '' ? null : body.customDomain, theme: body.theme, published: body.published,
    });
    if (body.components) await this.setComponents(auth, publicId, body.components);
    await this.audit.log(auth, 'status_page.update', 'status_page', publicId);
    return this.get(auth, publicId);
  }

  async remove(auth, publicId) {
    const r = await this.row(auth, publicId);
    await this.db.query('DELETE FROM status_pages WHERE id = $1', [r.id]);
    await this.audit.log(auth, 'status_page.delete', 'status_page', publicId, { slug: r.slug });
    return { ok: true };
  }

  // Components are replaced as a whole; the order of the array is the display order
  async setComponents(auth, publicId, components) {
    const r = await this.row(auth, publicId);
    await this.db.tx(async (tx) => {
      await tx.query('DELETE FROM status_components WHERE page_id = $1', [r.id]);
      for (const [i, c] of components.entries()) {
        const monitorId = c.monitorId ? await internalId(this.db, 'monitors', auth.orgId, c.monitorId, 'Monitor') : null;
        const groupId = c.groupId ? await internalId(this.db, 'monitor_groups', auth.orgId, c.groupId, 'Group') : null;
        await tx.insertRow('status_components', { pageId: r.id, name: c.name, description: c.description ?? null, monitorId, groupId, position: i });
      }
    });
    return this.get(auth, publicId);
  }

  async subscribers(auth, publicId) {
    const r = await this.row(auth, publicId);
    const rows = await this.db.query('SELECT email, verified, created_at FROM status_subscribers WHERE page_id = $1 ORDER BY created_at DESC LIMIT 500', [r.id]);
    return { data: rows.map((s) => ({ email: s.email, verified: s.verified, createdAt: s.created_at })) };
  }

  async removeSubscriber(auth, publicId, email) {
    const r = await this.row(auth, publicId);
    await this.db.query('DELETE FROM status_subscribers WHERE page_id = $1 AND email = $2', [r.id, email]);
    return { ok: true };
  }
}

module.exports = { StatusPagesService };

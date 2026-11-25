const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { MailerService } = require('../platform/mailer.service');
const { AuditService } = require('../audit/audit.service');
const { StatusPagesService } = require('./status-pages.service');
const { emailLayout } = require('../platform/email-layout');
const { notFound, conflict } = require('../common/errors');
const config = require('../config');
const { logger } = require('../common/logger');

const dto = (r, updates) => ({
  id: r.public_id, kind: r.kind, title: r.title, status: r.status, impact: r.impact, startsAt: r.starts_at, endsAt: r.ends_at, resolvedAt: r.resolved_at,
  updates: updates.filter((u) => u.incident_id === r.id).map((u) => ({ status: u.status, body: u.body, createdAt: u.created_at })),
});

@Injectable()
@Dependencies(DatabaseService, MailerService, AuditService, StatusPagesService)
class StatusIncidentsService {
  constructor(db, mailer, audit, pages) {
    Object.assign(this, { db, mailer, audit, pages });
  }

  async list(auth, pageId) {
    const page = await this.pages.row(auth, pageId);
    const rows = await this.db.query('SELECT * FROM status_incidents WHERE page_id = $1 ORDER BY starts_at DESC LIMIT 100', [page.id]);
    const updates = rows.length ? await this.db.query('SELECT * FROM status_updates WHERE incident_id = ANY($1) ORDER BY created_at', [rows.map((r) => r.id)]) : [];
    return { data: rows.map((r) => dto(r, updates)) };
  }

  async one(auth, pageId, publicId) {
    const page = await this.pages.row(auth, pageId);
    const r = await this.db.one('SELECT * FROM status_incidents WHERE page_id = $1 AND public_id = $2', [page.id, publicId]);
    if (!r) throw notFound('Status incident');
    return { page, row: r };
  }

  async create(auth, pageId, body) {
    const page = await this.pages.row(auth, pageId);
    const row = await this.db.insertRow('status_incidents', {
      pageId: page.id, kind: body.kind, title: body.title, status: body.kind === 'maintenance' ? 'scheduled' : 'investigating', impact: body.impact,
      startsAt: body.startsAt || new Date(), endsAt: body.endsAt || null,
    });
    await this.db.insertRow('status_updates', { incidentId: row.id, status: body.kind === 'maintenance' ? 'scheduled' : 'investigating', body: body.message });
    await this.audit.log(auth, 'status_incident.create', 'status_page', pageId, { title: body.title });
    this.notify(page, body.title, body.message, row.status).catch((err) => logger.warn({ err }, 'subscriber mail failed'));
    return (await this.list(auth, pageId)).data.find((i) => i.id === row.publicId);
  }

  async addUpdate(auth, pageId, publicId, body) {
    const { page, row } = await this.one(auth, pageId, publicId);
    if (row.resolved_at) throw conflict('This incident is already resolved');
    const resolved = body.status === 'resolved' || body.status === 'completed';
    await this.db.insertRow('status_updates', { incidentId: row.id, status: body.status, body: body.message });
    await this.db.query('UPDATE status_incidents SET status = $2, resolved_at = CASE WHEN $3 THEN now() ELSE NULL END WHERE id = $1', [row.id, body.status, resolved]);
    this.notify(page, row.title, body.message, body.status).catch((err) => logger.warn({ err }, 'subscriber mail failed'));
    return (await this.list(auth, pageId)).data.find((i) => i.id === publicId);
  }

  async remove(auth, pageId, publicId) {
    const { row } = await this.one(auth, pageId, publicId);
    await this.db.query('DELETE FROM status_incidents WHERE id = $1', [row.id]);
    return { ok: true };
  }

  async notify(page, title, message, status) {
    const subs = await this.db.query('SELECT email, token FROM status_subscribers WHERE page_id = $1 AND verified', [page.id]);
    for (const s of subs) {
      const { html, text } = emailLayout({
        title: `${page.name}: ${title}`, lines: [`Status: ${status}`, message],
        button: { label: 'View status page', url: `${config.appUrl}/status/${page.slug}` },
      });
      await this.mailer.send({ to: s.email, subject: `[${page.name}] ${title} (${status})`, html, text });
    }
  }
}

module.exports = { StatusIncidentsService };

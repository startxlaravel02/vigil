const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { MailerService } = require('../platform/mailer.service');
const { AuditService } = require('../audit/audit.service');
const { emailLayout } = require('../platform/email-layout');
const { buildReport, toCsv, toHtml, periodRange, duration } = require('./report-builder');
const { internalId } = require('../common/ids');
const { notFound } = require('../common/errors');
const config = require('../config');
const { logger } = require('../common/logger');

const FREQ_MS = { daily: 86400000, weekly: 7 * 86400000, monthly: 30 * 86400000 };
const FREQ_PERIOD = { daily: 'day', weekly: 'week', monthly: 'month' };

const scheduleDto = (r) => ({ id: r.public_id, projectId: r.project_public_id, frequency: r.frequency, recipients: r.recipients, lastSentAt: r.last_sent_at });

@Injectable()
@Dependencies(DatabaseService, MailerService, AuditService)
class ReportsService {
  constructor(db, mailer, audit) {
    Object.assign(this, { db, mailer, audit });
  }

  onApplicationBootstrap() {
    if (!config.hasRole('scheduler')) return;
    this.timer = setInterval(() => this.runDue().catch((err) => logger.error({ err }, 'report schedules failed')), 5 * 60000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async projectIds(auth, projectPublicId) {
    if (!projectPublicId) return auth.projectScope || null;
    return [await internalId(this.db, 'projects', auth.orgId, projectPublicId, 'Project')];
  }

  async build(auth, q) {
    const { from, to } = periodRange(q.period, q.from, q.to);
    return buildReport(this.db, auth.orgId, { projectIds: await this.projectIds(auth, q.projectId), from, to });
  }

  async csv(auth, q) { return toCsv(await this.build(auth, q)); }

  async html(auth, q) { return toHtml(await this.build(auth, q)); }

  async schedules(auth) {
    const rows = await this.db.query(
      'SELECT s.*, p.public_id AS project_public_id FROM report_schedules s LEFT JOIN projects p ON p.id = s.project_id WHERE s.org_id = $1 ORDER BY s.id DESC', [auth.orgId]);
    return { data: rows.map(scheduleDto) };
  }

  async createSchedule(auth, body) {
    const projectId = body.projectId ? await internalId(this.db, 'projects', auth.orgId, body.projectId, 'Project') : null;
    const row = await this.db.insertRow('report_schedules', { orgId: auth.orgId, projectId, frequency: body.frequency, recipients: body.recipients, lastSentAt: new Date() });
    await this.audit.log(auth, 'report_schedule.create', 'report_schedule', row.publicId);
    return (await this.schedules(auth)).data.find((s) => s.id === row.publicId);
  }

  async removeSchedule(auth, publicId) {
    const rows = await this.db.query('DELETE FROM report_schedules WHERE org_id = $1 AND public_id = $2 RETURNING id', [auth.orgId, publicId]);
    if (!rows.length) throw notFound('Schedule');
    return { ok: true };
  }

  async sendNow(auth, publicId) {
    const s = await this.db.one('SELECT * FROM report_schedules WHERE org_id = $1 AND public_id = $2', [auth.orgId, publicId]);
    if (!s) throw notFound('Schedule');
    await this.deliver(s);
    return { ok: true };
  }

  async runDue() {
    const due = await this.db.query(
      `UPDATE report_schedules SET last_sent_at = now() WHERE id IN (
         SELECT id FROM report_schedules WHERE last_sent_at IS NULL OR last_sent_at < now() - (CASE frequency WHEN 'daily' THEN interval '1 day' WHEN 'weekly' THEN interval '7 days' ELSE interval '30 days' END)
         FOR UPDATE SKIP LOCKED) RETURNING *`);
    for (const s of due) await this.deliver(s).catch((err) => logger.warn({ err, scheduleId: s.id }, 'report delivery failed'));
  }

  async deliver(s) {
    const to = new Date();
    const from = new Date(to.getTime() - FREQ_MS[s.frequency]);
    const report = await buildReport(this.db, s.org_id, { projectIds: s.project_id ? [s.project_id] : null, from, to });
    const t = report.totals;
    const { html, text } = emailLayout({
      title: `${s.frequency[0].toUpperCase()}${s.frequency.slice(1)} uptime report`,
      lines: [`Average uptime: ${t.uptime === null ? 'no data' : `${t.uptime}%`}`, `Incidents: ${t.incidents}, total downtime ${duration(t.downtimeSec)}`, 'The full report is attached as CSV.'],
      button: { label: 'Open reports', url: `${config.appUrl}/reports` },
    });
    const attachments = [{ filename: `vigil-report-${to.toISOString().slice(0, 10)}.csv`, content: toCsv(report) }];
    for (const recipient of s.recipients) await this.mailer.send({ to: recipient, subject: `Vigil ${FREQ_PERIOD[s.frequency]}ly uptime report`, html, text, attachments });
    await this.db.insertRow('reports', { orgId: s.org_id, projectId: s.project_id, period: FREQ_PERIOD[s.frequency] });
  }
}

module.exports = { ReportsService };

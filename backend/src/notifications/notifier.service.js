const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { MailerService } = require('../platform/mailer.service');
const { EventsService } = require('../events/events.service');
const { InboxService } = require('./inbox.service');
const { registry } = require('./channels');
const { buildMessage, emailParts } = require('./message');
const { decryptJson } = require('../common/crypto');
const config = require('../config');
const stats = require('../common/stats');
const { logger } = require('../common/logger');

const MAX_ATTEMPTS = 5;
const backoffMs = (attempt) => Math.min(300000, 5000 * 2 ** attempt) * (0.8 + Math.random() * 0.4);

@Injectable()
@Dependencies(DatabaseService, MailerService, EventsService, InboxService)
class NotifierService {
  constructor(db, mailer, events, inbox) {
    Object.assign(this, { db, mailer, events, inbox });
    this.stopped = false;
  }

  onApplicationBootstrap() {
    if (!config.hasRole('notifier')) return;
    this.loop();
  }

  onModuleDestroy() {
    this.stopped = true;
  }

  async loop() {
    let lastRecover = 0;
    while (!this.stopped) {
      try {
        if (Date.now() - lastRecover > 30000) {
          lastRecover = Date.now();
          await this.db.query("UPDATE notifications SET status = 'retry' WHERE status = 'sending' AND next_attempt_at < now() - interval '2 minutes'");
        }
        const n = await this.tick();
        if (n === 0) await new Promise((r) => setTimeout(r, 1000));
      } catch (err) {
        logger.error({ err }, 'notifier tick failed');
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }

  async tick() {
    const rows = await this.db.query(
      `WITH due AS (
         SELECT id FROM notifications WHERE status IN ('pending', 'retry') AND next_attempt_at <= now()
         ORDER BY next_attempt_at LIMIT 25 FOR UPDATE SKIP LOCKED)
       UPDATE notifications n SET status = 'sending', attempts = n.attempts + 1, next_attempt_at = now()
       FROM due WHERE n.id = due.id RETURNING n.*`);
    await Promise.all(rows.map((n) => this.process(n)));
    return rows.length;
  }

  async process(n) {
    try {
      const [monitor, incident] = await Promise.all([
        n.monitor_id ? this.db.one('SELECT * FROM monitors WHERE id = $1', [n.monitor_id]) : null,
        n.incident_id ? this.db.one('SELECT * FROM incidents WHERE id = $1', [n.incident_id]) : null,
      ]);
      if (!monitor) return this.finish(n, 'skipped', 'monitor deleted');
      const later = n.kind === 'escalation' || n.kind === 'reminder';
      if (incident && (incident.suppressed || (later && incident.state !== 'open'))) return this.finish(n, 'skipped', incident.suppressed ? 'suppressed by parent' : `incident ${incident.state}`);
      const message = buildMessage({ kind: n.kind === 'escalation' ? 'opened' : n.kind, incident, monitor, payload: n.payload });
      const label = await this.deliver(n, message, incident, monitor);
      await this.finish(n, 'sent');
      stats.alertsSent += 1;
      if (incident) {
        await this.db.insertRow('incident_events', { incidentId: incident.id, type: 'notified', body: `${message.kind === 'recovered' ? 'Recovery sent' : 'Alert sent'} via ${label}`, meta: { notificationId: n.id } });
      }
    } catch (err) {
      const text = String(err.message || err).slice(0, 400);
      if (n.attempts >= MAX_ATTEMPTS) await this.finish(n, 'failed', text);
      else await this.db.query("UPDATE notifications SET status = 'retry', error = $2, next_attempt_at = $3 WHERE id = $1", [n.id, text, new Date(Date.now() + backoffMs(n.attempts))]);
      logger.warn({ notificationId: n.id, attempts: n.attempts, error: text }, 'notification failed');
    }
  }

  finish(n, status, error = null) {
    return this.db.query('UPDATE notifications SET status = $2, error = $3, sent_at = CASE WHEN $2 = \'sent\' THEN now() ELSE sent_at END WHERE id = $1', [n.id, status, error]);
  }

  async deliver(n, message, incident, monitor) {
    if (n.user_id) {
      const user = await this.db.one('SELECT id, email FROM users WHERE id = $1', [n.user_id]);
      const parts = emailParts(message);
      await this.mailer.send({ to: user.email, subject: parts.subject, text: parts.text, html: parts.html });
      await this.pushInbox(monitor.org_id, [user.id], message);
      return `email to ${user.email}`;
    }
    const channel = await this.db.one('SELECT * FROM alert_channels WHERE id = $1', [n.channel_id]);
    if (!channel) throw new Error('channel deleted');
    if (channel.type === 'in_app') {
      await this.pushInbox(monitor.org_id, await this.inbox.orgMemberIds(monitor.org_id), message);
      return 'in-app';
    }
    await registry[channel.type].send(decryptJson(channel.config_enc), message, { mailer: this.mailer });
    return `${channel.type} (${channel.name})`;
  }

  pushInbox(orgId, userIds, message) {
    return this.inbox.push(orgId, userIds, 'alert', { title: message.title, text: message.text, severity: message.severity, url: message.url, incidentId: message.incidentId });
  }
}

module.exports = { NotifierService };

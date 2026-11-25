const crypto = require('crypto');
const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { EventsService } = require('../events/events.service');
const { postJson } = require('../notifications/channels/http');
const { sign } = require('../notifications/channels/webhook.channel');
const { encrypt, decrypt } = require('../common/crypto');
const { notFound } = require('../common/errors');
const config = require('../config');
const { logger } = require('../common/logger');

const MAX_ATTEMPTS = 6;
const EVENTS = ['monitor.state', 'monitor.created', 'monitor.deleted', 'incident.opened', 'incident.resolved', 'incident.updated'];
const backoffMs = (n) => Math.min(3600000, 10000 * 3 ** (n - 1));

const dto = (r) => ({ id: r.public_id, url: r.url, events: r.events, active: r.active, createdAt: r.created_at });

// Outbound webhooks: events from the in-process hook become delivery rows; the notifier role sends them with retries
@Injectable()
@Dependencies(DatabaseService, AuditService, EventsService)
class WebhooksService {
  constructor(db, audit, events) {
    Object.assign(this, { db, audit, events });
    events.webhookSink = (event) => this.enqueue(event).catch((err) => logger.warn({ err }, 'webhook enqueue failed'));
  }

  onApplicationBootstrap() {
    if (!config.hasRole('notifier')) return;
    this.timer = setInterval(() => this.deliverDue().catch((err) => logger.error({ err }, 'webhook delivery failed')), 3000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async enqueue({ orgId, type, data }) {
    if (!EVENTS.includes(type)) return;
    const endpoints = await this.db.query('SELECT id FROM webhook_endpoints WHERE org_id = $1 AND active AND ($2 = ANY(events) OR \'*\' = ANY(events))', [orgId, type]);
    for (const e of endpoints) {
      await this.db.insertRow('webhook_deliveries', { endpointId: e.id, event: type, payload: { event: type, createdAt: new Date().toISOString(), data } });
    }
  }

  async deliverDue() {
    const rows = await this.db.query(
      `WITH due AS (SELECT id FROM webhook_deliveries WHERE status IN ('pending', 'retry') AND next_attempt_at <= now() ORDER BY next_attempt_at LIMIT 20 FOR UPDATE SKIP LOCKED)
       UPDATE webhook_deliveries d SET status = 'sending', attempts = d.attempts + 1 FROM due WHERE d.id = due.id RETURNING d.*`);
    await Promise.all(rows.map((d) => this.send(d)));
  }

  async send(d) {
    const ep = await this.db.one('SELECT * FROM webhook_endpoints WHERE id = $1', [d.endpoint_id]);
    if (!ep || !ep.active) return this.db.query("UPDATE webhook_deliveries SET status = 'failed', response = 'endpoint removed' WHERE id = $1", [d.id]);
    const ts = Math.floor(Date.now() / 1000);
    const body = JSON.stringify(d.payload);
    try {
      const res = await postJson(ep.url, d.payload, { 'x-vigil-signature': sign(decrypt(ep.secret_enc), body, ts), 'x-vigil-event': d.event, 'x-vigil-delivery': String(d.id) });
      await this.db.query("UPDATE webhook_deliveries SET status = 'sent', response_status = $2, response = $3 WHERE id = $1", [d.id, res.status, res.body.toString('utf8').slice(0, 300)]);
    } catch (err) {
      const final = d.attempts >= MAX_ATTEMPTS;
      await this.db.query('UPDATE webhook_deliveries SET status = $2, response = $3, next_attempt_at = $4 WHERE id = $1',
        [d.id, final ? 'failed' : 'retry', String(err.message).slice(0, 300), new Date(Date.now() + backoffMs(d.attempts))]);
    }
  }

  async list(auth) {
    const rows = await this.db.query('SELECT * FROM webhook_endpoints WHERE org_id = $1 ORDER BY id DESC', [auth.orgId]);
    return { data: rows.map(dto), events: EVENTS };
  }

  async create(auth, body) {
    const secret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
    const row = await this.db.insertRow('webhook_endpoints', { orgId: auth.orgId, url: body.url, secretEnc: encrypt(secret), events: body.events, active: true });
    await this.audit.log(auth, 'webhook.create', 'webhook', row.publicId, { url: body.url });
    return { id: row.publicId, url: body.url, events: body.events, active: true, secret };
  }

  async row(auth, publicId) {
    const r = await this.db.one('SELECT * FROM webhook_endpoints WHERE org_id = $1 AND (public_id = $2)', [auth.orgId, publicId]).catch(() => null);
    if (!r) throw notFound('Webhook');
    return r;
  }

  async update(auth, publicId, body) {
    const r = await this.row(auth, publicId);
    await this.db.updateRow('webhook_endpoints', { id: r.id }, { url: body.url, events: body.events, active: body.active });
    return dto(await this.row(auth, publicId));
  }

  async remove(auth, publicId) {
    const r = await this.row(auth, publicId);
    await this.db.query('DELETE FROM webhook_endpoints WHERE id = $1', [r.id]);
    await this.audit.log(auth, 'webhook.delete', 'webhook', publicId);
    return { ok: true };
  }

  async deliveries(auth, publicId) {
    const r = await this.row(auth, publicId);
    const rows = await this.db.query('SELECT id, event, status, attempts, response_status, response, created_at FROM webhook_deliveries WHERE endpoint_id = $1 ORDER BY id DESC LIMIT 50', [r.id]);
    return { data: rows.map((d) => ({ id: d.id, event: d.event, status: d.status, attempts: d.attempts, responseStatus: d.response_status, response: d.response, createdAt: d.created_at })) };
  }

  async ping(auth, publicId) {
    const r = await this.row(auth, publicId);
    await this.db.insertRow('webhook_deliveries', { endpointId: r.id, event: 'ping', payload: { event: 'ping', createdAt: new Date().toISOString(), data: { message: 'Hello from Vigil' } } });
    return { queued: true };
  }
}

module.exports = { WebhooksService, EVENTS };

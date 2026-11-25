const { Injectable, Dependencies } = require('@nestjs/common');
const { Client } = require('pg');
const { DatabaseService } = require('../database/database.service');
const { resolveUrl } = require('../database/data-source');
const config = require('../config');
const { logger } = require('../common/logger');

const CHANNEL = 'vigil_events';

@Injectable()
@Dependencies(DatabaseService)
class EventsService {
  constructor(db) {
    this.db = db;
    this.clients = new Map();
    this.webhookSink = null;
  }

  async onApplicationBootstrap() {
    if (config.hasRole('api')) await this.listen();
  }

  async onModuleDestroy() {
    this.stopped = true;
    clearInterval(this.pinger);
    if (this.listener) await this.listener.end().catch(() => {});
  }

  // Data is kept small: NOTIFY payloads are limited to 8000 bytes
  emit(orgId, type, data = {}) {
    const event = { orgId, type, data };
    if (this.webhookSink) this.webhookSink(event);
    return this.db.notify(CHANNEL, event).catch((err) => logger.warn({ err }, 'notify failed'));
  }

  async listen() {
    this.listener = new Client({ connectionString: resolveUrl() });
    this.listener.on('error', (err) => { logger.warn({ err }, 'event listener error'); this.reconnect(); });
    this.listener.on('end', () => this.reconnect());
    this.listener.on('notification', (msg) => this.relay(msg.payload));
    await this.listener.connect();
    await this.listener.query(`LISTEN ${CHANNEL}`);
    this.pinger = this.pinger || setInterval(() => this.ping(), 25000).unref();
  }

  reconnect() {
    if (this.stopped || this.reconnecting) return;
    this.reconnecting = true;
    setTimeout(() => {
      this.reconnecting = false;
      this.listen().catch(() => this.reconnect());
    }, 2000).unref();
  }

  relay(payload) {
    let event;
    try { event = JSON.parse(payload); } catch { return; }
    const set = this.clients.get(event.orgId);
    if (!set) return;
    const frame = `event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`;
    for (const res of set) res.write(frame);
  }

  ping() {
    for (const set of this.clients.values()) for (const res of set) res.write(': ping\n\n');
  }

  subscribe(orgId, res) {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write('retry: 3000\n\n');
    if (!this.clients.has(orgId)) this.clients.set(orgId, new Set());
    this.clients.get(orgId).add(res);
    res.on('close', () => {
      const set = this.clients.get(orgId);
      set?.delete(res);
      if (set && !set.size) this.clients.delete(orgId);
    });
  }
}

module.exports = { EventsService };

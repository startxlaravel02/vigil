const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { PipelineService } = require('../results/pipeline.service');
const { pass } = require('../checks/common/result');
const { notFound, badRequest } = require('../common/errors');
const { pick, percentile } = require('./parsers');
const { logger } = require('../common/logger');

const CACHE_MS = 30000;
const MAX_PAGES_PER_MINUTE = 50;

const minuteOf = (ts) => new Date(Math.floor(ts / 60000) * 60000);

@Injectable()
@Dependencies(DatabaseService, PipelineService)
class IngestService {
  constructor(db, pipeline) {
    Object.assign(this, { db, pipeline });
    this.cache = new Map();
    this.rum = new Map();
  }

  onApplicationBootstrap() {
    this.timer = setInterval(() => this.flushRum().catch((err) => logger.warn({ err }, 'rum flush failed')), 15000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.flushRum().catch(() => {});
  }

  async monitorByToken(token, types) {
    const hit = this.cache.get(token);
    let monitor = hit && Date.now() - hit.at < CACHE_MS ? hit.monitor : null;
    if (!monitor) {
      monitor = await this.db.one('SELECT * FROM monitors WHERE secret_token = $1', [token]);
      if (this.cache.size > 5000) this.cache.clear();
      this.cache.set(token, { at: Date.now(), monitor });
    }
    if (!monitor || !types.includes(monitor.type)) throw notFound('Monitor');
    return monitor;
  }

  async heartbeat(token, { ok = true, message, durationMs } = {}) {
    const monitor = await this.monitorByToken(token, ['heartbeat']);
    if (monitor.paused) return { ok: true, paused: true };
    await this.db.query(
      'UPDATE heartbeats SET last_ping_at = now(), last_status = $2, ping_count = ping_count + 1 WHERE monitor_id = $1', [monitor.id, ok ? 'ok' : 'fail']);
    const result = ok ? pass({ message: message || 'Heartbeat received', responseMs: durationMs ?? null }) : { ...pass(), ok: false, message: message || 'Job reported a failure', reason: 'other' };
    await this.pipeline.recordPush(monitor, result);
    return { ok: true };
  }

  async metrics(token, metrics, extra = {}) {
    const monitor = await this.monitorByToken(token, ['node_metrics', 'server_metrics']);
    if (monitor.paused) return { ok: true, paused: true };
    const clean = pick(metrics);
    if (!Object.keys(clean).length) throw badRequest('No numeric metrics found in the payload');
    await this.pipeline.recordPush(monitor, pass({ message: `${Object.keys(clean).length} metrics received`, metrics: clean, responseMs: clean.latencyMs ?? null, details: extra }));
    return { ok: true, accepted: Object.keys(clean).length };
  }

  async rumBeacon(token, origin, beacon) {
    const monitor = await this.monitorByToken(token, ['rum']);
    if (monitor.paused) return { ok: true };
    const allowed = monitor.config.allowedOrigins || [];
    if (allowed.length && origin && !allowed.includes(origin)) throw badRequest('Origin not allowed');
    if (Math.random() > (monitor.config.samplingRate ?? 1)) return { ok: true, sampled: false };
    const page = String(beacon.page || '/').split('?')[0].slice(0, 200) || '/';
    const key = `${monitor.id}|${minuteOf(Date.now()).toISOString()}|${page}`;
    let b = this.rum.get(key);
    if (!b) {
      const prefix = `${monitor.id}|${minuteOf(Date.now()).toISOString()}|`;
      const pages = [...this.rum.keys()].filter((k) => k.startsWith(prefix)).length;
      if (this.rum.size > 20000 || pages >= MAX_PAGES_PER_MINUTE) return { ok: true, dropped: true };
      b = { monitor, minute: minuteOf(Date.now()), page, views: 0, lcp: [], cls: [], inp: [], errors: 0 };
      this.rum.set(key, b);
    }
    b.views += 1;
    for (const k of ['lcp', 'cls', 'inp']) if (Number.isFinite(Number(beacon[k]))) b[k].push(Number(beacon[k]));
    if (beacon.error) b.errors += 1;
    return { ok: true };
  }

  // Beacons are aggregated per monitor, minute and page; one result per monitor per flush feeds state and thresholds
  async flushRum() {
    const batch = [...this.rum.entries()];
    const now = Date.now();
    const ready = batch.filter(([, b]) => b.minute.getTime() + 60000 <= now || b.views > 500);
    if (!ready.length) return;
    const byMonitor = new Map();
    for (const [key, b] of ready) {
      this.rum.delete(key);
      await this.db.query(
        `INSERT INTO rum_minutes (monitor_id, minute, page, views, lcp_p75, cls_p75, inp_p75, errors) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (monitor_id, minute, page) DO UPDATE SET views = rum_minutes.views + $4, errors = rum_minutes.errors + $8,
           lcp_p75 = COALESCE($5, rum_minutes.lcp_p75), cls_p75 = COALESCE($6, rum_minutes.cls_p75), inp_p75 = COALESCE($7, rum_minutes.inp_p75)`,
        [b.monitor.id, b.minute, b.page, b.views, percentile(b.lcp, 0.75), percentile(b.cls, 0.75), percentile(b.inp, 0.75), b.errors]);
      const agg = byMonitor.get(b.monitor.id) || { monitor: b.monitor, views: 0, errors: 0, lcp: [], cls: [], inp: [] };
      agg.views += b.views;
      agg.errors += b.errors;
      for (const k of ['lcp', 'cls', 'inp']) agg[k].push(...b[k]);
      byMonitor.set(b.monitor.id, agg);
    }
    for (const a of byMonitor.values()) {
      const metrics = { views: a.views, errorRate: a.views ? +(100 * a.errors / a.views).toFixed(2) : 0 };
      for (const k of ['lcp', 'cls', 'inp']) if (a[k].length) metrics[k] = percentile(a[k], 0.75);
      await this.pipeline.recordPush(a.monitor, pass({ message: `${a.views} page views`, metrics, responseMs: metrics.lcp ?? null }));
    }
  }
}

module.exports = { IngestService };

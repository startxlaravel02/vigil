const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { camelAll } = require('../common/sql');
const { RANGES, SCOPED_HOURLY } = require('./overview-sql');

const CACHE_MS = 30000;
const DAY = 86400000;

@Injectable()
@Dependencies(DatabaseService)
class OverviewService {
  constructor(db) {
    this.db = db;
    this.cache = new Map();
  }

  async cached(auth, key, q, fn) {
    const k = `${auth.orgId}|${auth.projectScope || ''}|${key}|${JSON.stringify(q)}`;
    const hit = this.cache.get(k);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const value = await fn();
    if (this.cache.size > 2000) this.cache.clear();
    this.cache.set(k, { at: Date.now(), value });
    return value;
  }

  async projectIds(auth, projectPublicId) {
    if (!projectPublicId) return auth.projectScope || null;
    const row = await this.db.one('SELECT id FROM projects WHERE org_id = $1 AND public_id = $2', [auth.orgId, projectPublicId]);
    const ids = row ? [row.id] : [-1];
    return auth.projectScope ? ids.filter((i) => auth.projectScope.includes(i)) : ids;
  }

  hourly(auth, projectIds, ms) {
    return { params: [auth.orgId, projectIds, new Date(Date.now() - ms)] };
  }

  summary(auth, q) {
    return this.cached(auth, 'summary', q, async () => {
      const pids = await this.projectIds(auth, q.projectId);
      const [counts, now, prev, incidents, mttr, checks] = await Promise.all([
        this.db.one(
          `SELECT count(*)::int AS total,
             count(*) FILTER (WHERE m.paused)::int AS paused,
             count(*) FILTER (WHERE NOT m.paused AND s.state = 'up')::int AS up,
             count(*) FILTER (WHERE NOT m.paused AND s.state = 'degraded')::int AS degraded,
             count(*) FILTER (WHERE NOT m.paused AND s.state = 'down')::int AS down,
             count(*) FILTER (WHERE NOT m.paused AND s.state = 'maintenance')::int AS maintenance,
             count(*) FILTER (WHERE NOT m.paused AND (s.state = 'pending' OR s.state IS NULL))::int AS pending
           FROM monitors m LEFT JOIN monitor_state s ON s.monitor_id = m.id
           WHERE m.org_id = $1 AND m.is_system = false AND ($2::bigint[] IS NULL OR m.project_id = ANY($2))`, [auth.orgId, pids]),
        this.windowStats(auth, pids, DAY, 0),
        this.windowStats(auth, pids, 2 * DAY, DAY),
        this.db.one(
          `SELECT count(*) FILTER (WHERE i.state <> 'resolved' AND NOT i.suppressed)::int AS open, count(*) FILTER (WHERE i.started_at > now() - interval '24 hours')::int AS last24
           FROM incidents i JOIN monitors m ON m.id = i.monitor_id WHERE i.org_id = $1 AND ($2::bigint[] IS NULL OR m.project_id = ANY($2))`, [auth.orgId, pids]),
        this.db.one(
          `SELECT avg(i.duration_sec) AS mttr FROM incidents i JOIN monitors m ON m.id = i.monitor_id
           WHERE i.org_id = $1 AND i.resolved_at > now() - interval '30 days' AND ($2::bigint[] IS NULL OR m.project_id = ANY($2))`, [auth.orgId, pids]),
        this.db.one(
          `SELECT count(*)::int AS n FROM check_results c JOIN monitors m ON m.id = c.monitor_id
           WHERE m.org_id = $1 AND c.checked_at > now() - interval '24 hours' AND ($2::bigint[] IS NULL OR m.project_id = ANY($2))`, [auth.orgId, pids]),
      ]);
      return {
        monitors: counts,
        uptime: { value: now.uptime, previous: prev.uptime },
        avgResponseMs: { value: now.avgMs, previous: prev.avgMs },
        incidents: { open: incidents.open, last24h: incidents.last24 },
        mttrSec: mttr.mttr === null ? null : Math.round(mttr.mttr),
        checks24h: checks.n,
      };
    });
  }

  // Uptime and average over [now - fromMs, now - toMs]
  async windowStats(auth, pids, fromMs, toMs) {
    const { params } = this.hourly(auth, pids, fromMs);
    const r = await this.db.one(
      `WITH ${SCOPED_HOURLY} SELECT sum(checks)::float AS checks, sum(failures)::float AS failures, sum(avg_ms * checks) / NULLIF(sum(checks), 0) AS avg_ms
       FROM h WHERE bucket < now() - make_interval(secs => ${toMs / 1000})`, params);
    return { uptime: r.checks ? +(100 * (1 - r.failures / r.checks)).toFixed(3) : null, avgMs: r.avg_ms };
  }

  responseTimes(auth, q) {
    return this.cached(auth, 'rt', q, async () => {
      const span = { '24h': DAY, '7d': 7 * DAY, '30d': 30 * DAY, '90d': 90 * DAY }[q.range] || DAY;
      const pids = await this.projectIds(auth, q.projectId);
      const { params } = this.hourly(auth, pids, span);
      const bucket = span > 45 * DAY ? 'day' : 'hour';
      const rows = await this.db.query(
        `WITH ${SCOPED_HOURLY} SELECT date_trunc('${bucket}', bucket) AS ts, sum(avg_ms * checks) / NULLIF(sum(checks), 0) AS avg_ms, max(p95_ms) AS p95_ms,
           sum(checks)::int AS checks, sum(failures)::int AS failures
         FROM h GROUP BY 1 ORDER BY 1`, params);
      return { range: q.range, bucket, data: camelAll(rows) };
    });
  }

  needsAttention(auth, q) {
    return this.cached(auth, 'attention', q, async () => {
      const pids = await this.projectIds(auth, q.projectId);
      const rows = await this.db.query(
        `SELECT m.public_id AS id, m.name, m.type, s.state, s.since, s.last_message, s.flapping, s.consecutive_failures,
           (SELECT i.public_id FROM incidents i WHERE i.monitor_id = m.id AND i.resolved_at IS NULL ORDER BY i.started_at DESC LIMIT 1) AS incident_id
         FROM monitors m JOIN monitor_state s ON s.monitor_id = m.id
         WHERE m.org_id = $1 AND m.is_system = false AND m.paused = false AND ($2::bigint[] IS NULL OR m.project_id = ANY($2))
           AND (s.state IN ('down', 'degraded') OR s.flapping)
         ORDER BY (s.state = 'down') DESC, s.since LIMIT 12`, [auth.orgId, pids]);
      return { data: camelAll(rows) };
    });
  }

  uptimeStrips(auth, q) {
    return this.cached(auth, 'strips', q, async () => {
      const pids = await this.projectIds(auth, q.projectId);
      const { params } = this.hourly(auth, pids, 30 * DAY);
      const rows = await this.db.query(
        `WITH ${SCOPED_HOURLY},
         days AS (SELECT monitor_id, date_trunc('day', bucket)::date AS day, sum(checks)::float AS checks, sum(failures)::float AS failures FROM h GROUP BY 1, 2),
         top AS (SELECT s.id, s.public_id, s.name FROM scoped s JOIN monitor_state st ON st.monitor_id = s.id ORDER BY (st.state = 'down') DESC, (st.state = 'degraded') DESC, s.name LIMIT 12)
         SELECT t.public_id AS id, t.name, to_char(d.day, 'YYYY-MM-DD') AS day, CASE WHEN d.checks > 0 THEN round((100 * (1 - d.failures / d.checks))::numeric, 2) END AS uptime
         FROM top t LEFT JOIN days d ON d.monitor_id = t.id ORDER BY t.name, d.day`, params);
      const byMonitor = new Map();
      for (const r of rows) {
        const m = byMonitor.get(r.id) || { id: r.id, name: r.name, days: [] };
        if (r.day) m.days.push({ day: r.day, uptime: r.uptime === null ? null : Number(r.uptime) });
        byMonitor.set(r.id, m);
      }
      return { data: [...byMonitor.values()] };
    });
  }

  slowest(auth, q) {
    return this.cached(auth, 'slowest', q, async () => {
      const pids = await this.projectIds(auth, q.projectId);
      const { params } = this.hourly(auth, pids, DAY);
      const rows = await this.db.query(
        `WITH ${SCOPED_HOURLY} SELECT s.public_id AS id, s.name, s.type, sum(h.avg_ms * h.checks) / NULLIF(sum(h.checks), 0) AS avg_ms, max(h.p95_ms) AS p95_ms
         FROM h JOIN scoped s ON s.id = h.monitor_id WHERE h.avg_ms IS NOT NULL GROUP BY s.id, s.public_id, s.name, s.type ORDER BY 4 DESC NULLS LAST LIMIT 8`, params);
      return { data: camelAll(rows) };
    });
  }

  failures(auth, q) {
    return this.cached(auth, 'failures', q, async () => {
      const pids = await this.projectIds(auth, q.projectId);
      const { params } = this.hourly(auth, pids, DAY);
      const [locations, reasons] = await Promise.all([
        this.db.query(
          `WITH ${SCOPED_HOURLY} SELECT l.name AS location, sum(h.checks)::int AS checks, sum(h.failures)::int AS failures
           FROM h JOIN locations l ON l.id = h.location_id GROUP BY l.name ORDER BY 3 DESC`, params),
        this.db.query(
          `WITH ${SCOPED_HOURLY} SELECT e.key AS reason, sum(e.value::int)::int AS count FROM h, jsonb_each_text(h.reasons) e GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, params),
      ]);
      return { locations: camelAll(locations), reasons: camelAll(reasons) };
    });
  }

  expiring(auth, q) {
    return this.cached(auth, 'expiring', q, async () => {
      const pids = await this.projectIds(auth, q.projectId);
      const rows = await this.db.query(
        `SELECT m.public_id AS id, m.name, m.type, ms.value AS days_left FROM monitors m
         JOIN LATERAL (SELECT value FROM metric_samples WHERE monitor_id = m.id AND name = 'daysLeft' ORDER BY ts DESC LIMIT 1) ms ON true
         WHERE m.org_id = $1 AND m.type IN ('ssl', 'domain_expiry') AND m.paused = false AND ($2::bigint[] IS NULL OR m.project_id = ANY($2)) AND ms.value <= 60
         ORDER BY ms.value LIMIT 8`, [auth.orgId, pids]);
      return { data: camelAll(rows) };
    });
  }

  incidentTimeline(auth, q) {
    return this.cached(auth, 'timeline', q, async () => {
      const pids = await this.projectIds(auth, q.projectId);
      const rows = await this.db.query(
        `SELECT i.public_id AS id, i.severity, i.started_at, i.resolved_at, i.cause, m.name AS monitor_name
         FROM incidents i JOIN monitors m ON m.id = i.monitor_id
         WHERE i.org_id = $1 AND i.started_at > now() - interval '7 days' AND NOT i.suppressed AND ($2::bigint[] IS NULL OR m.project_id = ANY($2))
         ORDER BY i.started_at DESC LIMIT 40`, [auth.orgId, pids]);
      return { data: camelAll(rows) };
    });
  }

  recentIncidents(auth, q) {
    return this.cached(auth, 'recent', q, async () => {
      const pids = await this.projectIds(auth, q.projectId);
      const rows = await this.db.query(
        `SELECT i.public_id AS id, i.state, i.severity, i.started_at, i.resolved_at, i.duration_sec, i.cause, m.name AS monitor_name
         FROM incidents i JOIN monitors m ON m.id = i.monitor_id
         WHERE i.org_id = $1 AND ($2::bigint[] IS NULL OR m.project_id = ANY($2)) ORDER BY i.started_at DESC LIMIT 8`, [auth.orgId, pids]);
      return { data: camelAll(rows) };
    });
  }

  rum(auth, q) {
    return this.cached(auth, 'rum', q, async () => {
      const pids = await this.projectIds(auth, q.projectId);
      const r = await this.db.one(
        `SELECT coalesce(sum(r.views), 0)::int AS views, coalesce(sum(r.errors), 0)::int AS errors,
           percentile_cont(0.75) WITHIN GROUP (ORDER BY r.lcp_p75) AS lcp, percentile_cont(0.75) WITHIN GROUP (ORDER BY r.cls_p75) AS cls,
           percentile_cont(0.75) WITHIN GROUP (ORDER BY r.inp_p75) AS inp, count(DISTINCT r.monitor_id)::int AS sites
         FROM rum_minutes r JOIN monitors m ON m.id = r.monitor_id
         WHERE m.org_id = $1 AND r.minute > now() - interval '24 hours' AND ($2::bigint[] IS NULL OR m.project_id = ANY($2))`, [auth.orgId, pids]);
      return r;
    });
  }

  mailbox(auth) {
    return this.cached(auth, 'mailbox', {}, async () => {
      const r = await this.db.one(
        `SELECT count(*)::int AS accounts, count(*) FILTER (WHERE status = 'connected')::int AS healthy, count(*) FILTER (WHERE status IN ('needs_attention', 'error'))::int AS broken,
           coalesce(avg(sync_lag_ms) FILTER (WHERE status = 'connected'), 0)::int AS avg_lag_ms FROM mail_accounts WHERE org_id = $1`, [auth.orgId]);
      const unread = await this.db.one("SELECT count(*)::int AS n FROM mail_messages WHERE org_id = $1 AND NOT is_read AND received_at > now() - interval '30 days'", [auth.orgId]);
      return { accounts: r.accounts, healthy: r.healthy, broken: r.broken, avgLagMs: r.avg_lag_ms, unread: unread.n };
    });
  }
}

module.exports = { OverviewService, RANGES };

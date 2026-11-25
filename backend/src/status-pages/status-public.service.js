const crypto = require('crypto');
const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { MailerService } = require('../platform/mailer.service');
const { emailLayout } = require('../platform/email-layout');
const { notFound, badRequest } = require('../common/errors');
const config = require('../config');

const CACHE_MS = 30000;
const RANK = { operational: 0, maintenance: 1, degraded: 2, partial_outage: 3, major_outage: 4 };
const FROM_MONITOR = { up: 'operational', pending: 'operational', maintenance: 'maintenance', degraded: 'degraded', down: 'major_outage' };

const worst = (list) => list.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'operational');

@Injectable()
@Dependencies(DatabaseService, MailerService)
class StatusPublicService {
  constructor(db, mailer) {
    Object.assign(this, { db, mailer });
    this.cache = new Map();
  }

  async page(where, value) {
    const r = await this.db.one(`SELECT id, public_id, slug, name, description, theme, custom_domain, published FROM status_pages WHERE ${where} AND published`, [value]);
    if (!r) throw notFound('Status page');
    return r;
  }

  bySlug(slug) { return this.view(() => this.page('slug = $1', slug), slug); }

  byHost(host) { return this.view(() => this.page('custom_domain = $1', String(host).split(':')[0].toLowerCase()), `host:${host}`); }

  async view(find, key) {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const page = await find();
    const value = await this.build(page);
    if (this.cache.size > 500) this.cache.clear();
    this.cache.set(key, { at: Date.now(), value });
    return value;
  }

  async build(page) {
    const comps = await this.db.query(
      `SELECT c.id, c.public_id, c.name, c.description,
         CASE WHEN c.monitor_id IS NOT NULL THEN ARRAY[c.monitor_id] ELSE COALESCE((SELECT array_agg(m.id) FROM monitors m WHERE m.group_id = c.group_id AND NOT m.paused), '{}') END AS monitor_ids
       FROM status_components c WHERE c.page_id = $1 ORDER BY c.position, c.id`, [page.id]);
    const allIds = [...new Set(comps.flatMap((c) => c.monitor_ids))];
    const [states, days] = await Promise.all([
      allIds.length ? this.db.query('SELECT monitor_id, state, in_maintenance FROM monitor_state WHERE monitor_id = ANY($1)', [allIds]) : [],
      allIds.length ? this.db.query(
        `SELECT monitor_id, to_char(date_trunc('day', bucket), 'YYYY-MM-DD') AS day, sum(checks)::float AS checks, sum(failures)::float AS failures
         FROM rollups_hourly WHERE monitor_id = ANY($1) AND bucket >= now() - interval '90 days' GROUP BY 1, 2`, [allIds]) : [],
    ]);
    const stateOf = new Map(states.map((s) => [s.monitor_id, FROM_MONITOR[s.state] || 'operational']));
    const components = comps.map((c) => {
      const statuses = c.monitor_ids.map((id) => stateOf.get(id) || 'operational');
      const failing = statuses.filter((s) => s === 'major_outage').length;
      const status = failing && failing < statuses.length ? 'partial_outage' : worst(statuses);
      return { id: c.public_id, name: c.name, description: c.description, status, uptime: this.strip(days, c.monitor_ids) };
    });
    const incidents = await this.incidents(page.id);
    const manualImpact = incidents.filter((i) => !i.resolvedAt && i.kind === 'incident').map((i) => (i.impact === 'major' ? 'major_outage' : 'degraded'));
    const overall = worst([...components.map((c) => c.status), ...manualImpact]);
    return { name: page.name, slug: page.slug, description: page.description, theme: page.theme, status: overall, components, incidents };
  }

  // 90 daily buckets, oldest first; null = no data for that day
  strip(rows, monitorIds) {
    const set = new Set(monitorIds);
    const byDay = new Map();
    for (const r of rows) {
      if (!set.has(r.monitor_id)) continue;
      const d = byDay.get(r.day) || { checks: 0, failures: 0 };
      d.checks += r.checks;
      d.failures += r.failures;
      byDay.set(r.day, d);
    }
    const out = [];
    let totalChecks = 0;
    let totalFailures = 0;
    for (let i = 89; i >= 0; i--) {
      const day = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      const d = byDay.get(day);
      out.push({ day, uptime: d && d.checks ? +(100 * (1 - d.failures / d.checks)).toFixed(2) : null });
      if (d) { totalChecks += d.checks; totalFailures += d.failures; }
    }
    return { days: out, percent: totalChecks ? +(100 * (1 - totalFailures / totalChecks)).toFixed(3) : null };
  }

  async incidents(pageId) {
    const rows = await this.db.query(
      "SELECT * FROM status_incidents WHERE page_id = $1 AND (resolved_at IS NULL OR resolved_at > now() - interval '14 days' OR ends_at > now()) ORDER BY starts_at DESC LIMIT 20", [pageId]);
    const updates = rows.length ? await this.db.query('SELECT * FROM status_updates WHERE incident_id = ANY($1) ORDER BY created_at DESC', [rows.map((r) => r.id)]) : [];
    return rows.map((r) => ({
      id: r.public_id, kind: r.kind, title: r.title, status: r.status, impact: r.impact, startsAt: r.starts_at, endsAt: r.ends_at, resolvedAt: r.resolved_at,
      updates: updates.filter((u) => u.incident_id === r.id).map((u) => ({ status: u.status, body: u.body, createdAt: u.created_at })),
    }));
  }

  async subscribe(slug, email) {
    const page = await this.page('slug = $1', slug);
    const token = crypto.randomBytes(24).toString('hex');
    const row = await this.db.one(
      `INSERT INTO status_subscribers (page_id, email, token) VALUES ($1, $2, $3)
       ON CONFLICT (page_id, email) DO UPDATE SET token = CASE WHEN status_subscribers.verified THEN status_subscribers.token ELSE $3 END RETURNING token, verified`, [page.id, email.toLowerCase(), token]);
    if (!row.verified) {
      const { html, text } = emailLayout({
        title: `Confirm your subscription to ${page.name}`, lines: ['Click the button to start receiving status updates.'],
        button: { label: 'Confirm subscription', url: `${config.appUrl}/status/confirm/${row.token}` },
      });
      await this.mailer.send({ to: email, subject: `Confirm your subscription to ${page.name}`, html, text });
    }
    return { ok: true };
  }

  async confirm(token) {
    const rows = await this.db.query('UPDATE status_subscribers SET verified = true WHERE token = $1 RETURNING page_id', [token]);
    if (!rows.length) throw badRequest('Invalid or expired link');
    return { ok: true, slug: (await this.db.one('SELECT slug FROM status_pages WHERE id = $1', [rows[0].page_id])).slug };
  }

  async unsubscribe(token) {
    const rows = await this.db.query('DELETE FROM status_subscribers WHERE token = $1 RETURNING id', [token]);
    if (!rows.length) throw badRequest('Invalid or expired link');
    return { ok: true };
  }

  async badge(monitorPublicId, kind) {
    const m = await this.db.one(
      `SELECT m.id, m.name, COALESCE(s.state, 'pending') AS state, m.badge_public FROM monitors m LEFT JOIN monitor_state s ON s.monitor_id = m.id WHERE m.public_id = $1`, [monitorPublicId]);
    if (!m || !m.badge_public) throw notFound('Badge');
    let label = 'status';
    let value = m.state;
    let color = { up: '#12a150', degraded: '#d98a00', down: '#e5484d', maintenance: '#7c5cff' }[m.state] || '#98a2b3';
    if (kind === 'uptime') {
      const r = await this.db.one(
        `SELECT sum(checks)::float AS c, sum(failures)::float AS f FROM rollups_hourly WHERE monitor_id = $1 AND bucket >= now() - interval '30 days'`, [m.id]);
      label = 'uptime 30d';
      value = r.c ? `${(100 * (1 - r.f / r.c)).toFixed(2)}%` : 'n/a';
      color = r.c && r.f / r.c < 0.001 ? '#12a150' : '#d98a00';
    }
    return renderBadge(label, value, color);
  }
}

function renderBadge(label, value, color) {
  const w1 = label.length * 6.4 + 14;
  const w2 = value.length * 6.4 + 14;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w1 + w2}" height="20" role="img" aria-label="${label}: ${value}"><linearGradient id="g" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-opacity=".12"/></linearGradient><rect width="${w1 + w2}" height="20" rx="3" fill="#555"/><rect x="${w1}" width="${w2}" height="20" rx="3" fill="${color}"/><rect width="${w1 + w2}" height="20" rx="3" fill="url(#g)"/><g fill="#fff" font-family="Verdana,sans-serif" font-size="11" text-anchor="middle"><text x="${w1 / 2}" y="14">${label}</text><text x="${w1 + w2 / 2}" y="14">${value}</text></g></svg>`;
}

module.exports = { StatusPublicService };

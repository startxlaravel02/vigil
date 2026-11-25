const { DatabaseService } = require('../database/database.service');
const { OrgsService } = require('../organizations/orgs.service');
const { hashPassword } = require('../auth/password');
const { encryptJson, randomToken } = require('../common/crypto');
const { validateAndSplit } = require('../monitors/config-validation');
const { encryptSecrets } = require('../monitors/monitor-secrets');
const { ensureRange } = require('../jobs/partitions');
const { rng, hourlyRows, rawRows, sampleRows, rumRows, bulkInsert } = require('./demo-history');
const { seedMail } = require('./demo-mail');
const config = require('../config');

const PASSWORD = 'Demo@12345';
const HOUR = 3600000;

// outages are expressed in hours ago: { from, to } with from > to
const MONITORS = [
  { key: 'site', name: 'Marketing site', type: 'website', cfg: { url: 'https://example.com' }, intervalSec: 60, baseMs: 180, http: true, https: true, tags: ['production', 'web'], project: 'Production', outages: [{ from: 410, to: 409, rate: 1, message: 'HTTP 503 Service Unavailable', reason: 'status' }] },
  { key: 'api', name: 'Public API health', type: 'rest_api', cfg: { url: `http://localhost:${config.port}/health` }, intervalSec: 60, baseMs: 14, http: true, tags: ['production', 'api'], project: 'Production', outages: [{ from: 200, to: 198, rate: 0.7, message: 'Request timed out', reason: 'timeout' }, { from: 52, to: 51, rate: 0.5, message: 'HTTP 502 Bad Gateway', reason: 'status' }] },
  { key: 'docs', name: 'Docs portal', type: 'website', cfg: { url: 'https://www.iana.org/help/example-domains' }, intervalSec: 120, baseMs: 260, http: true, https: true, tags: ['web'], project: 'Production', outages: [{ from: 600, to: 597, rate: 0.9, message: 'Connection failed (ECONNRESET)', reason: 'connection' }] },
  { key: 'ssl', name: 'SSL: example.com', type: 'ssl', cfg: { host: 'example.com' }, intervalSec: 3600, baseMs: 90, tags: ['production'], project: 'Production', daysLeft: 21 },
  { key: 'domain', name: 'Domain: example.com', type: 'domain_expiry', cfg: { domain: 'example.com' }, intervalSec: 21600, baseMs: 400, tags: ['production'], project: 'Production', daysLeft: 118 },
  { key: 'dns', name: 'DNS: example.com', type: 'dns', cfg: { domain: 'example.com', recordType: 'A' }, intervalSec: 300, baseMs: 24, tags: ['production'], project: 'Production' },
  { key: 'port', name: 'Git over HTTPS (github.com:443)', type: 'port', cfg: { host: 'github.com', port: 443 }, intervalSec: 120, baseMs: 38, tags: ['network'], project: 'Marketing', outages: [{ from: 120, to: 119, rate: 1, message: 'Connection timed out', reason: 'timeout' }] },
  { key: 'heartbeat', name: 'Nightly backup job', type: 'heartbeat', cfg: { expectedPeriodSec: 86400, graceSec: 1800 }, intervalSec: 86400, baseMs: 0, tags: ['jobs'], project: 'Production' },
  { key: 'server', name: 'web-01 server metrics', type: 'server_metrics', cfg: { hostname: 'web-01' }, intervalSec: 60, baseMs: 0, tags: ['infra'], project: 'Production', samples: [['cpuPercent', 34, 18], ['memPercent', 61, 8], ['diskPercent', 54, 1], ['load1', 0.9, 0.5]] },
  { key: 'node', name: 'Checkout service (Node.js)', type: 'node_metrics', cfg: { serviceName: 'checkout' }, intervalSec: 60, baseMs: 0, tags: ['api'], project: 'Production', samples: [['eventLoopLagMs', 6, 4], ['heapUsedMb', 180, 30], ['requestRate', 42, 25], ['errorRate', 0.4, 0.3], ['latencyMs', 95, 35]] },
  { key: 'rum', name: 'Real users: example.com', type: 'rum', cfg: { siteUrl: 'https://example.com', allowedOrigins: [] }, intervalSec: 60, baseMs: 0, tags: ['web'], project: 'Marketing' },
  { key: 'legacy', name: 'Legacy reports service', type: 'website', cfg: { url: 'http://localhost:9/status' }, intervalSec: 60, baseMs: 120, http: true, tags: ['legacy'], project: 'Production' },
];

const INCIDENTS = [
  { m: 'site', from: 410, to: 409, severity: 'down', cause: 'HTTP 503 Service Unavailable', ack: 'sam' },
  { m: 'api', from: 200, to: 198, severity: 'down', cause: 'Request timed out', ack: 'priya' },
  { m: 'api', from: 52, to: 51, severity: 'degraded', cause: 'HTTP 502 Bad Gateway', ack: 'sam' },
  { m: 'docs', from: 600, to: 597, severity: 'down', cause: 'Connection failed (ECONNRESET)', ack: null },
  { m: 'port', from: 120, to: 119, severity: 'down', cause: 'Connection timed out', ack: 'sam' },
];

async function createUsers(db, orgs) {
  const hash = await hashPassword(PASSWORD);
  const mk = (email, name) => db.insertRow('users', { email, name, passwordHash: hash, emailVerifiedAt: new Date(), timezone: 'Asia/Karachi' });
  const owner = await mk('demo@vigil.local', 'Demo Owner');
  const sam = await mk('sam@vigil.local', 'Sam Carter');
  const priya = await mk('priya@vigil.local', 'Priya Nair');
  const org = await orgs.create({ id: owner.id, email: owner.email, timezone: 'Asia/Karachi' }, 'Acme Studio');
  const business = await db.one("SELECT id FROM plans WHERE code = 'business'");
  await db.updateRow('organizations', { id: org.id }, { planId: business.id, timezone: 'Asia/Karachi' });
  await db.insertRow('memberships', { orgId: org.id, userId: sam.id, role: 'admin' });
  await db.insertRow('memberships', { orgId: org.id, userId: priya.id, role: 'member' });
  return { owner, org, users: { owner, sam, priya } };
}

async function createMonitors(db, org, owner, projects, locationId, policyId) {
  const out = {};
  for (const def of MONITORS) {
    const { config: cfg, secrets } = validateAndSplit(def.type, def.cfg);
    const push = ['heartbeat', 'server_metrics', 'node_metrics', 'rum'].includes(def.type);
    const row = await db.insertRow('monitors', {
      orgId: org.id, projectId: projects[def.project], type: def.type, name: def.name, tags: def.tags, config: cfg, secretsEnc: encryptSecrets(secrets), thresholds: [],
      intervalSec: def.intervalSec, timeoutMs: 15000, failureThreshold: 2, recoveryThreshold: 1, confirm: false, policyId, paused: false,
      nextRunAt: push ? null : new Date(Date.now() + Math.random() * 20000), secretToken: randomToken(24), badgePublic: def.key === 'site', createdBy: owner.id,
    });
    await db.insertRow('monitor_locations', { monitorId: row.id, locationId, isPrimary: true });
    await db.insertRow('monitor_state', { monitorId: row.id, orgId: org.id, state: 'up', since: new Date(Date.now() - 20 * 24 * HOUR), lastCheckedAt: new Date(Date.now() - 60000) });
    if (def.type === 'heartbeat') await db.insertRow('heartbeats', { monitorId: row.id, lastPingAt: new Date(Date.now() - 6 * HOUR), lastStatus: 'ok', pingCount: 412 });
    out[def.key] = { ...def, id: row.id, publicId: row.publicId };
  }
  return out;
}

async function createHistory(db, monitors, locationId, probeId) {
  const now = Date.now();
  await ensureRange(db, new Date(now - 31 * 24 * HOUR), new Date(now));
  for (const m of Object.values(monitors)) {
    const rand = rng(m.id * 7919);
    const push = ['server_metrics', 'node_metrics', 'rum'].includes(m.type);
    await bulkInsert(db, 'rollups_hourly', hourlyRows(m, locationId, now, rand));
    if (!push && m.type !== 'heartbeat') await bulkInsert(db, 'check_results', rawRows(m, locationId, now, rand));
    if (m.http && m.key !== 'legacy') await bulkInsert(db, 'rollups_hourly', hourlyRows({ ...m, baseMs: m.baseMs * 1.35, outages: [] }, probeId, now, rng(m.id * 31)));
    if (m.samples) await bulkInsert(db, 'metric_samples', sampleRows(m, now, rand));
    if (m.daysLeft) await bulkInsert(db, 'metric_samples', [{ monitor_id: m.id, name: 'daysLeft', ts: new Date(now - 5 * 60000).toISOString(), value: m.daysLeft }]);
    if (m.type === 'rum') await bulkInsert(db, 'rum_minutes', rumRows(m.id, now, rand));
  }
}

async function createIncidents(db, org, monitors, users) {
  for (const i of INCIDENTS) {
    const startedAt = new Date(Date.now() - i.from * HOUR);
    const resolvedAt = new Date(Date.now() - i.to * HOUR);
    const row = await db.insertRow('incidents', {
      orgId: org.id, monitorId: monitors[i.m].id, state: 'resolved', severity: i.severity, startedAt, resolvedAt, durationSec: Math.round((resolvedAt - startedAt) / 1000),
      cause: i.cause, acknowledgedAt: i.ack ? new Date(startedAt.getTime() + 4 * 60000) : null, acknowledgedBy: i.ack ? users[i.ack].id : null, assignedTo: i.ack ? users[i.ack].id : null,
    });
    const events = [['opened', i.cause, null, startedAt], ['notified', 'Alert sent via email (Email (owner))', null, new Date(startedAt.getTime() + 2000)]];
    if (i.ack) events.push(['acknowledged', 'Acknowledged via web', users[i.ack].id, new Date(startedAt.getTime() + 4 * 60000)], ['comment', 'Looking into it.', users[i.ack].id, new Date(startedAt.getTime() + 6 * 60000)]);
    events.push(['resolved', `Recovered after ${Math.round((resolvedAt - startedAt) / 1000)} s`, null, resolvedAt]);
    for (const [type, body, actorId, createdAt] of events) await db.insertRow('incident_events', { incidentId: row.id, type, body, actorId, createdAt });
  }
}

async function createExtras(db, org, projects, monitors, policyId, users) {
  const ch = await db.insertRow('alert_channels', { orgId: org.id, type: 'in_app', name: 'In-app notifications', configEnc: encryptJson({}), verified: true });
  await db.insertRow('alert_channels', { orgId: org.id, type: 'slack', name: 'Slack #alerts (example)', configEnc: encryptJson({ webhookUrl: 'https://hooks.slack.com/services/T000/B000/replace-me' }), verified: false });
  const email = await db.one("SELECT public_id FROM alert_channels WHERE org_id = $1 AND type = 'email'", [org.id]);
  await db.query('UPDATE alert_policies SET name = $2, steps = $3, repeat_minutes = 30, repeat_max = 3, quiet_hours = $4 WHERE id = $1',
    [policyId, 'Production on-call', JSON.stringify([{ delayMin: 0, channelIds: [email.public_id, ch.publicId], userIds: [] }, { delayMin: 15, channelIds: [], userIds: [users.sam.publicId] }]), JSON.stringify({ start: '23:00', end: '07:00', timezone: 'Asia/Karachi', allowCritical: true })]);
  const group = await db.insertRow('monitor_groups', { orgId: org.id, projectId: projects.Production, name: 'Core services' });
  await db.query('UPDATE monitors SET group_id = $1 WHERE id = ANY($2)', [group.id, [monitors.api.id, monitors.site.id, monitors.dns.id]]);
  await db.query('UPDATE monitors SET parent_id = $1 WHERE id = $2', [monitors.api.id, monitors.node.id]);
  await db.insertRow('maintenance_windows', { orgId: org.id, name: 'Weekly database maintenance', scopeType: 'monitor', scopeId: monitors.api.id, cron: '0 3 * * 0', durationMin: 45, timezone: 'Asia/Karachi' });
  await db.insertRow('report_schedules', { orgId: org.id, projectId: projects.Production, frequency: 'weekly', recipients: ['demo@vigil.local'], lastSentAt: new Date() });
  const page = await db.insertRow('status_pages', { orgId: org.id, projectId: projects.Production, slug: 'acme', name: 'Acme Status', description: 'Live availability of Acme services.', theme: { accent: '#3b5bdb' }, published: true });
  for (const [i, [name, key]] of [['Website', 'site'], ['API', 'api'], ['Documentation', 'docs'], ['DNS', 'dns']].entries()) {
    await db.insertRow('status_components', { pageId: page.id, name, monitorId: monitors[key].id, position: i });
  }
  const inc = await db.insertRow('status_incidents', { pageId: page.id, kind: 'incident', title: 'Elevated API latency', status: 'resolved', impact: 'minor', startsAt: new Date(Date.now() - 52 * HOUR), resolvedAt: new Date(Date.now() - 51 * HOUR) });
  for (const [status, body] of [['investigating', 'We see elevated response times on the API.'], ['identified', 'A misbehaving upstream was found.'], ['resolved', 'Upstream restarted, latency is back to normal.']]) await db.insertRow('status_updates', { incidentId: inc.id, status, body });
  await db.insertRow('status_incidents', { pageId: page.id, kind: 'maintenance', title: 'Scheduled database upgrade', status: 'scheduled', impact: 'none', startsAt: new Date(Date.now() + 3 * 24 * HOUR), endsAt: new Date(Date.now() + 3 * 24 * HOUR + 2 * HOUR) });
}

async function removeLeftovers(db) {
  await db.query("DELETE FROM organizations WHERE name = 'Acme Studio' AND NOT is_system");
  await db.query("DELETE FROM users WHERE email IN ('demo@vigil.local', 'sam@vigil.local', 'priya@vigil.local')");
  for (const [table, col] of [['check_results', 'monitor_id'], ['metric_samples', 'monitor_id'], ['rollups_hourly', 'monitor_id'], ['rollups_daily', 'monitor_id'], ['rum_minutes', 'monitor_id']]) {
    await db.query(`DELETE FROM ${table} WHERE ${col} NOT IN (SELECT id FROM monitors)`);
  }
}

// Idempotent: a settings marker is written only after everything was created, so a failed run is cleaned up and retried
async function seedDemo(app) {
  const db = app.get(DatabaseService);
  if (await db.one("SELECT 1 AS x FROM system_settings WHERE key = 'demo_seeded'")) return;
  await removeLeftovers(db);
  const { owner, org, users } = await createUsers(db, app.get(OrgsService));
  const projects = {};
  for (const name of ['Production', 'Marketing']) projects[name] = (await db.insertRow('projects', { orgId: org.id, name, slug: name.toLowerCase() })).id;
  const policy = await db.one('SELECT id FROM alert_policies WHERE org_id = $1 LIMIT 1', [org.id]);
  await db.query('UPDATE projects SET default_policy_id = $1 WHERE org_id = $2', [policy.id, org.id]);
  const main = await db.one("SELECT id FROM locations WHERE code = 'main'");
  const probe = await db.insertRow('locations', { orgId: org.id, code: `probe-demo${org.id}`, name: 'Office network (demo)', region: 'Home lab', kind: 'probe', tokenHash: randomToken(16), allowPrivate: true });
  const monitors = await createMonitors(db, org, owner, projects, main.id, policy.id);
  await createHistory(db, monitors, main.id, probe.id);
  await createIncidents(db, org, monitors, users);
  await createExtras(db, org, projects, monitors, policy.id, users);
  await seedMail(db, org, owner, users);
  await db.query("UPDATE monitor_state SET since = now() - interval '9 days' WHERE org_id = $1", [org.id]);
  await db.query("INSERT INTO system_settings (key, value) VALUES ('demo_seeded', 'true')");
  console.log(`[seed] demo workspace ready: demo@vigil.local / ${PASSWORD}`);
}

module.exports = { seedDemo };

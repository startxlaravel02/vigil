const { DatabaseService } = require('../database/database.service');
const { OrgsService } = require('../organizations/orgs.service');
const { hashPassword } = require('../auth/password');
const { MonitorsService } = require('../monitors/monitors.service');
const config = require('../config');

const SELF = [
  { name: 'Vigil API', type: 'rest_api', config: { url: `http://localhost:${config.port}/health` }, intervalSec: 60 },
  { name: 'Vigil web app', type: 'website', config: { url: config.appUrl }, intervalSec: 120 },
];

async function seedSelfMonitors(app, orgId, userId) {
  const db = app.get(DatabaseService);
  if ((await db.one('SELECT count(*)::int AS n FROM monitors WHERE org_id = $1', [orgId])).n) return;
  const monitors = app.get(MonitorsService);
  const policy = await db.one('SELECT id FROM alert_policies WHERE org_id = $1 ORDER BY id LIMIT 1', [orgId]);
  const project = await db.insertRow('projects', { orgId, name: 'Vigil', slug: 'vigil', defaultPolicyId: policy.id });
  for (const m of SELF) await monitors.create({ orgId, userId, role: 'owner' }, { ...m, projectId: project.publicId, tags: ['vigil'], thresholds: [] });
  console.log('[seed] self-monitoring monitors created');
}

// Idempotent: creates the staff account and the internal organisation that monitors Vigil itself
async function seedPlatform(app) {
  const db = app.get(DatabaseService);
  const orgs = app.get(OrgsService);
  let admin = await db.one('SELECT * FROM users WHERE lower(email) = lower($1)', [config.superadmin.email]);
  if (!admin) {
    admin = await db.insertRow('users', {
      email: config.superadmin.email.toLowerCase(), name: 'Platform Admin', passwordHash: await hashPassword(config.superadmin.password),
      isStaff: true, emailVerifiedAt: new Date(),
    });
    console.log(`[seed] super admin created: ${config.superadmin.email}`);
  }
  let system = await db.one('SELECT id FROM organizations WHERE is_system = true');
  if (!system) {
    const org = await orgs.create({ id: admin.id, email: admin.email, timezone: 'UTC' }, 'Vigil (internal)');
    const business = await db.one("SELECT id FROM plans WHERE code = 'business'");
    await db.updateRow('organizations', { id: org.id }, { isSystem: true, planId: business.id });
    system = org;
    console.log('[seed] internal organisation created');
  }
  await seedSelfMonitors(app, system.id, admin.id);
}

module.exports = { seedPlatform };

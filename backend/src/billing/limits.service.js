const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { limitExceeded } = require('../common/errors');

const COUNTS = {
  monitors: { sql: 'SELECT count(*)::int AS n FROM monitors WHERE org_id = $1 AND is_system = false', limit: 'max_monitors', label: 'monitors' },
  mailboxes: { sql: 'SELECT count(*)::int AS n FROM mail_accounts WHERE org_id = $1', limit: 'max_mailboxes', label: 'mailboxes' },
  statusPages: { sql: 'SELECT count(*)::int AS n FROM status_pages WHERE org_id = $1', limit: 'max_status_pages', label: 'status pages' },
  members: {
    sql: `SELECT ((SELECT count(*) FROM memberships WHERE org_id = $1) +
                  (SELECT count(*) FROM invitations WHERE org_id = $1 AND accepted_at IS NULL AND expires_at > now()))::int AS n`,
    limit: 'max_members', label: 'team members',
  },
};

@Injectable()
@Dependencies(DatabaseService)
class LimitsService {
  constructor(db) {
    this.db = db;
  }

  // A failed payment keeps data but drops the organisation to Free limits once the grace period is over
  async planFor(orgId) {
    return this.db.one(
      `SELECT p.* FROM organizations o
       JOIN plans p ON p.id = CASE WHEN o.billing_status IN ('past_due', 'canceled') AND (o.grace_until IS NULL OR o.grace_until < now())
         THEN (SELECT id FROM plans WHERE code = 'free') ELSE o.plan_id END
       WHERE o.id = $1`, [orgId]);
  }

  async usage(orgId) {
    const out = {};
    for (const [key, def] of Object.entries(COUNTS)) out[key] = (await this.db.one(def.sql, [orgId])).n;
    return out;
  }

  async assertCan(orgId, resource) {
    const def = COUNTS[resource];
    const plan = await this.planFor(orgId);
    const { n } = await this.db.one(def.sql, [orgId]);
    if (n >= plan[def.limit]) throw limitExceeded(`The ${plan.name} plan allows ${plan[def.limit]} ${def.label}. Upgrade the plan to add more.`);
  }

  async assertInterval(orgId, intervalSec) {
    const plan = await this.planFor(orgId);
    if (intervalSec < plan.min_interval_sec) {
      throw limitExceeded(`The ${plan.name} plan allows a check interval of ${plan.min_interval_sec >= 60 ? `${plan.min_interval_sec / 60} min` : `${plan.min_interval_sec} s`} or longer.`);
    }
  }

  async assertLocations(orgId, count) {
    const plan = await this.planFor(orgId);
    if (count > plan.max_locations) throw limitExceeded(`The ${plan.name} plan allows ${plan.max_locations} location(s) per monitor.`);
  }

  async assertChannelType(orgId, type) {
    const plan = await this.planFor(orgId);
    if (type === 'in_app' || plan.channel_types.includes('*') || plan.channel_types.includes(type)) return;
    throw limitExceeded(`The ${plan.name} plan supports these channels: ${plan.channel_types.join(', ')}. Upgrade to use ${type}.`);
  }

  async assertMailSends(orgId) {
    const plan = await this.planFor(orgId);
    const row = await this.db.one(
      'SELECT mail_sent_today FROM usage_counters WHERE org_id = $1 AND mail_sent_day = CURRENT_DATE', [orgId]);
    if (row && row.mail_sent_today >= plan.max_sends_per_day) throw limitExceeded(`Daily send limit of ${plan.max_sends_per_day} messages reached.`);
  }

  countMailSend(orgId) {
    return this.db.query(
      `INSERT INTO usage_counters (org_id, period, mail_sent, mail_sent_day, mail_sent_today)
       VALUES ($1, date_trunc('month', now())::date, 1, CURRENT_DATE, 1)
       ON CONFLICT (org_id, period) DO UPDATE SET mail_sent = usage_counters.mail_sent + 1,
         mail_sent_today = CASE WHEN usage_counters.mail_sent_day = CURRENT_DATE THEN usage_counters.mail_sent_today + 1 ELSE 1 END,
         mail_sent_day = CURRENT_DATE`, [orgId]);
  }

  countCheckRuns(orgId, n) {
    return this.db.query(
      `INSERT INTO usage_counters (org_id, period, check_runs) VALUES ($1, date_trunc('month', now())::date, $2)
       ON CONFLICT (org_id, period) DO UPDATE SET check_runs = usage_counters.check_runs + $2`, [orgId, n]);
  }
}

module.exports = { LimitsService };

const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { OrgsService } = require('../organizations/orgs.service');
const { HOURLY, DAILY } = require('./rollups');
const { ensurePartitions, dropOldPartitions } = require('./partitions');
const config = require('../config');
const { logger } = require('../common/logger');

const LOCKS = { rollup: 7001, daily: 7002, retention: 7003, housekeeping: 7004 };

// Jobs run on the scheduler role. A transaction-scoped advisory lock makes sure only one instance executes a given job at a time.
@Injectable()
@Dependencies(DatabaseService, OrgsService)
class MaintenanceJobsService {
  constructor(db, orgs) {
    Object.assign(this, { db, orgs });
    this.timers = [];
  }

  async onApplicationBootstrap() {
    if (!config.hasRole('scheduler')) return;
    await ensurePartitions(this.db).catch((err) => logger.warn({ err }, 'partition setup failed'));
    this.every(60000, 'rollup', () => this.rollupHourly(3));
    this.every(15 * 60000, 'daily', () => this.rollupDaily(3));
    this.every(60 * 60000, 'retention', () => this.retention());
    this.every(60 * 60000, 'housekeeping', () => this.housekeeping());
    setTimeout(() => this.rollupHourly(48).catch(() => {}), 3000).unref();
  }

  onModuleDestroy() {
    this.timers.forEach(clearInterval);
  }

  every(ms, name, fn) {
    const t = setInterval(() => this.locked(name, fn).catch((err) => logger.error({ err, job: name }, 'job failed')), ms);
    t.unref();
    this.timers.push(t);
  }

  async locked(name, fn) {
    await this.db.tx(async (tx) => {
      const r = await tx.one('SELECT pg_try_advisory_xact_lock($1) AS ok', [LOCKS[name]]);
      if (r.ok) await fn();
    });
  }

  rollupHourly(hours) {
    return this.db.query(HOURLY, [hours]);
  }

  rollupDaily(days) {
    return this.db.query(DAILY, [days]);
  }

  // Each plan keeps raw results for its retention window; rollups are kept for a year
  async retention() {
    const plans = await this.db.query('SELECT id, retention_days FROM plans');
    for (const p of plans) {
      for (const [table, col] of [['check_results', 'checked_at'], ['metric_samples', 'ts']]) {
        await this.db.query(
          `DELETE FROM ${table} WHERE ${col} < now() - make_interval(days => $1) AND monitor_id IN (
             SELECT m.id FROM monitors m JOIN organizations o ON o.id = m.org_id WHERE o.plan_id = $2)`, [p.retention_days, p.id]);
      }
    }
    await this.db.query("DELETE FROM rum_minutes WHERE minute < now() - interval '90 days'");
    await this.db.query("DELETE FROM rollups_hourly WHERE bucket < now() - interval '400 days'");
    await this.db.query("DELETE FROM rollups_daily WHERE bucket < now() - interval '800 days'");
    await this.db.query("DELETE FROM notifications WHERE created_at < now() - interval '60 days' AND status IN ('sent', 'failed', 'skipped')");
    await this.db.query("DELETE FROM inbox_notifications WHERE created_at < now() - interval '60 days'");
    await dropOldPartitions(this.db);
  }

  async housekeeping() {
    await ensurePartitions(this.db);
    await this.orgs.purgeDue();
    await this.db.query("DELETE FROM sessions WHERE expires_at < now() - interval '7 days'").catch(() => {});
    if (config.deadManSwitchUrl) await fetch(config.deadManSwitchUrl).catch(() => {});
  }
}

module.exports = { MaintenanceJobsService };

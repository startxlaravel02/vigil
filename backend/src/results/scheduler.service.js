const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { QueueService } = require('../queue/queue.service');
const { PULL_TYPES } = require('../checks/registry');
const config = require('../config');
const stats = require('../common/stats');
const { logger } = require('../common/logger');

const BATCH = 200;

@Injectable()
@Dependencies(DatabaseService, QueueService)
class SchedulerService {
  constructor(db, queue) {
    Object.assign(this, { db, queue });
    this.stopped = false;
  }

  onApplicationBootstrap() {
    if (config.hasRole('scheduler')) this.loop();
  }

  onModuleDestroy() {
    this.stopped = true;
  }

  async loop() {
    while (!this.stopped) {
      const started = Date.now();
      let claimed = 0;
      try {
        claimed = await this.tick();
      } catch (err) {
        logger.error({ err }, 'scheduler tick failed');
      }
      const wait = claimed >= BATCH ? 0 : Math.max(50, 1000 - (Date.now() - started));
      await new Promise((r) => setTimeout(r, wait));
    }
  }

  // Claims due monitors with SKIP LOCKED and moves next_run_at in the same transaction, so two schedulers never take the same slot
  async tick() {
    const due = await this.db.tx(async (tx) => {
      const rows = await tx.query(
        `SELECT id, org_id, interval_sec, next_run_at FROM monitors
         WHERE paused IS FALSE AND next_run_at IS NOT NULL AND next_run_at <= now() AND type = ANY($1)
         ORDER BY next_run_at LIMIT ${BATCH} FOR UPDATE SKIP LOCKED`, [PULL_TYPES]);
      if (rows.length) {
        await tx.query(
          'UPDATE monitors SET next_run_at = now() + make_interval(secs => interval_sec * (1 + random() * 0.1)) WHERE id = ANY($1)', [rows.map((r) => r.id)]);
      }
      return rows;
    });
    if (!due.length) {
      stats.schedulerLagMs = 0;
      return 0;
    }
    const now = Date.now();
    stats.schedulerLagMs = Math.max(...due.map((r) => now - new Date(r.next_run_at).getTime()), 0);
    const links = await this.db.query(
      `SELECT ml.monitor_id, ml.location_id, l.kind, l.code FROM monitor_locations ml JOIN locations l ON l.id = ml.location_id WHERE ml.monitor_id = ANY($1)`,
      [due.map((r) => r.id)]);
    const byMonitor = new Map();
    for (const l of links) byMonitor.set(l.monitor_id, [...(byMonitor.get(l.monitor_id) || []), l]);
    const jobs = [];
    for (const m of due) {
      const slot = new Date(m.next_run_at).getTime();
      for (const l of byMonitor.get(m.id) || []) {
        const queue = l.kind === 'probe' ? `probe-check-${l.code}` : 'check';
        jobs.push(this.queue.send(queue, { monitorId: m.id, locationId: l.location_id, slot, intervalSec: m.interval_sec }, { id: this.queue.jobId(m.id, l.location_id, slot) }));
      }
    }
    await Promise.all(jobs);
    return due.length;
  }
}

module.exports = { SchedulerService };

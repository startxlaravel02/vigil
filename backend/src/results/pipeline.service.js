const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { LimitsService } = require('../billing/limits.service');
const { MaintenanceService } = require('../maintenance/maintenance.service');
const { AlarmsService } = require('../alarms/alarms.service');
const { ResultsService } = require('./results.service');
const { RunnerService } = require('./runner.service');
const { enrichWebsite: computeWebsiteEnrichment } = require('./website-enrichment');
const stats = require('../common/stats');
const { logger } = require('../common/logger');

@Injectable()
@Dependencies(DatabaseService, LimitsService, MaintenanceService, AlarmsService, ResultsService, RunnerService)
class PipelineService {
  constructor(db, limits, maintenance, alarms, results, runner) {
    Object.assign(this, { db, limits, maintenance, alarms, results, runner });
    this.usage = new Map();
    this.mainLocationId = null;
  }

  onApplicationBootstrap() {
    this.flusher = setInterval(() => this.flushUsage(), 30000);
    this.flusher.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.flusher);
    await this.flushUsage();
  }

  async flushUsage() {
    const entries = [...this.usage.entries()];
    this.usage.clear();
    for (const [orgId, n] of entries) await this.limits.countCheckRuns(orgId, n).catch((err) => logger.warn({ err }, 'usage flush failed'));
  }

  async mainLocation() {
    if (!this.mainLocationId) this.mainLocationId = (await this.db.one("SELECT id FROM locations WHERE code = 'main'")).id;
    return this.mainLocationId;
  }

  // Job entry point for a scheduled, manual or confirmation check
  async execute(data) {
    const monitor = await this.db.one('SELECT * FROM monitors WHERE id = $1', [data.monitorId]);
    if (!monitor || (monitor.paused && !data.manual)) return;
    if (!data.manual && !data.confirm && data.slot && Date.now() - data.slot > monitor.interval_sec * 500) {
      stats.schedulerDropped += 1;
      return;
    }
    const location = await this.db.one('SELECT * FROM locations WHERE id = $1', [data.locationId]);
    const link = await this.db.one('SELECT is_primary FROM monitor_locations WHERE monitor_id = $1 AND location_id = $2', [monitor.id, data.locationId]);
    if (!location || !link) return;
    const result = await this.runner.run(monitor, location);
    await this.handle(monitor, location.id, result, { isPrimary: link.is_primary, isConfirmation: !!data.confirm });
  }

  async handle(monitor, locationId, result, { isPrimary = true, isConfirmation = false, checkedAt } = {}) {
    const inMaintenance = await this.maintenance.isActive(monitor);
    const resultRow = await this.results.record(monitor, locationId, result, { checkedAt, inMaintenance, isConfirmation });
    this.usage.set(monitor.org_id, (this.usage.get(monitor.org_id) || 0) + 1);
    stats.checksRun += 1;
    if (!result.ok) stats.checksFailed += 1;
    await this.alarms.process(monitor, { result, resultRow, isPrimary, isConfirmation, inMaintenance, locationId });
    if (monitor.type === 'website' && isPrimary && !isConfirmation) this.enrichWebsite(monitor);
    if (monitor.type === 'webpage_speed' && isPrimary && !isConfirmation && result.details?.resourceSummary) {
      this.enrichWebpageSpeed(monitor, result.details.resourceSummary);
    }
    return resultRow;
  }

  // Fire-and-forget: domain expiry / SSL / blocklist are slow, rate-limited side-checks, run throttled and off the hot path.
  async enrichWebsite(monitor) {
    try {
      const state = await this.db.one('SELECT enrichment FROM monitor_state WHERE monitor_id = $1', [monitor.id]);
      const patch = await computeWebsiteEnrichment(monitor.config, state?.enrichment || {});
      if (patch) await this.db.query('UPDATE monitor_state SET enrichment = enrichment || $2::jsonb WHERE monitor_id = $1', [monitor.id, JSON.stringify(patch)]);
    } catch (err) {
      logger.warn({ err, monitorId: monitor.id }, 'website enrichment failed');
    }
  }

  // No throttling needed here (unlike enrichWebsite's slow third-party lookups) — the Lighthouse
  // audit already ran as part of the check itself, so this is just mirroring data that already
  // exists into the "latest state" column for the monitor detail page's Webpage Summary tab.
  async enrichWebpageSpeed(monitor, resourceSummary) {
    try {
      const patch = { resourceSummary: { ...resourceSummary, checkedAt: new Date().toISOString() } };
      await this.db.query('UPDATE monitor_state SET enrichment = enrichment || $2::jsonb WHERE monitor_id = $1', [monitor.id, JSON.stringify(patch)]);
    } catch (err) {
      logger.warn({ err, monitorId: monitor.id }, 'webpage speed enrichment failed');
    }
  }

  // Push monitors (heartbeat, metrics, RUM, mailbox sync) enter the same path as pull results
  async recordPush(monitor, result) {
    return this.handle(monitor, await this.mainLocation(), result, { isPrimary: true });
  }
}

module.exports = { PipelineService };

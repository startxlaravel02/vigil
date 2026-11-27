const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { getCheck } = require('../checks/registry');
const { fail } = require('../checks/common/result');
const { execute, normalize } = require('../checks/execute');
const { mergeSecrets } = require('../monitors/monitor-secrets');
const config = require('../config');

const prevMetrics = new Map();
const authCaches = new Map();
const authInFlight = new Map();

// When a monitor is checked from more than one location around the same moment and both need a
// fresh login/refresh, only run it once — concurrent callers await the same promise instead of
// each firing their own login (which would otherwise race and invalidate each other's token).
function authCacheFor(id, caches, inFlight) {
  return {
    get: () => caches.get(id),
    set: (v) => caches.set(id, v),
    inFlight: (fn) => {
      if (!inFlight.has(id)) inFlight.set(id, fn().finally(() => inFlight.delete(id)));
      return inFlight.get(id);
    },
  };
}

@Injectable()
@Dependencies(DatabaseService)
class RunnerService {
  constructor(db) {
    this.db = db;
  }

  baselineFor(monitorId) {
    return {
      get: async () => {
        const r = await this.db.one('SELECT hash, text_snapshot, structure FROM baselines WHERE monitor_id = $1', [monitorId]);
        return r ? { hash: r.hash, text: r.text_snapshot, structure: r.structure } : null;
      },
      set: (b) => this.db.query(
        `INSERT INTO baselines (monitor_id, hash, text_snapshot, structure, updated_at) VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (monitor_id) DO UPDATE SET hash = $2, text_snapshot = $3, structure = $4, updated_at = now()`,
        [monitorId, b.hash, b.text, JSON.stringify(b.structure)]),
    };
  }

  async run(monitor, location) {
    const def = getCheck(monitor.type);
    if (!def || def.kind !== 'pull') return normalize(fail(`Monitor type ${monitor.type} cannot be run`));
    const result = await execute(def, mergeSecrets(monitor.config, monitor.secrets_enc), {
      timeoutMs: monitor.timeout_ms, allowPrivate: location.kind === 'probe' ? location.allow_private : config.allowPrivateTargets,
      monitorId: monitor.id, previousMetrics: prevMetrics.get(monitor.id), baseline: this.baselineFor(monitor.id),
      authCache: authCacheFor(monitor.id, authCaches, authInFlight),
    });
    if (prevMetrics.size > 5000) prevMetrics.clear();
    prevMetrics.set(monitor.id, result.metrics);
    return result;
  }

  // "Test now": runs the unsaved config once and never touches stored state
  test(type, rawConfig, { timeoutMs = 15000, allowPrivate = config.allowPrivateTargets } = {}) {
    const def = getCheck(type);
    return execute(def, rawConfig, {
      timeoutMs, allowPrivate, monitorId: null, previousMetrics: null, baseline: { get: async () => null, set: async () => {} },
      authCache: { get: () => null, set: () => {}, inFlight: (fn) => fn() },
    });
  }
}

module.exports = { RunnerService, execute, normalize };

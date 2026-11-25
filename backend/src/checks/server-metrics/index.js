const { z } = require('../common/schemas');

const schema = z.object({ hostname: z.string().max(100).optional(), staleAfterSec: z.number().int().min(30).max(86400).default(300) });

module.exports = {
  type: 'server_metrics', kind: 'push', group: 'Push monitors', label: 'Server metrics', schema, secrets: [],
  defaults: { intervalSec: 60, timeoutMs: 10000, failureThreshold: 1 },
  metricNames: ['cpuPercent', 'memPercent', 'diskPercent', 'load1'],
};

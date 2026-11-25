const { z } = require('../common/schemas');

const schema = z.object({ serviceName: z.string().max(100).optional(), staleAfterSec: z.number().int().min(30).max(86400).default(300) });

module.exports = {
  type: 'node_metrics', kind: 'push', group: 'Push monitors', label: 'Node.js app metrics', schema, secrets: [],
  defaults: { intervalSec: 60, timeoutMs: 10000, failureThreshold: 1 },
  metricNames: ['eventLoopLagMs', 'heapUsedMb', 'cpuPercent', 'requestRate', 'errorRate', 'latencyMs'],
};

const { z } = require('../common/schemas');

const schema = z.object({
  expectedPeriodSec: z.number().int().min(10).max(2592000).default(300),
  graceSec: z.number().int().min(0).max(86400).default(60),
});

module.exports = {
  type: 'heartbeat', kind: 'push', group: 'Push monitors', label: 'Heartbeat (cron)', schema, secrets: [],
  defaults: { intervalSec: 60, timeoutMs: 10000, failureThreshold: 1 },
};

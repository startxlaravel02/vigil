const { z } = require('../common/schemas');

const schema = z.object({
  siteUrl: z.string().url().max(500),
  allowedOrigins: z.array(z.string().max(300)).max(20).default([]),
  samplingRate: z.number().min(0.01).max(1).default(1),
  staleAfterSec: z.number().int().min(60).max(604800).default(86400),
});

module.exports = {
  type: 'rum', kind: 'push', group: 'Push monitors', label: 'Real user monitoring', schema, secrets: [],
  defaults: { intervalSec: 60, timeoutMs: 10000, failureThreshold: 1 },
  metricNames: ['lcp', 'cls', 'inp', 'errorRate'],
};

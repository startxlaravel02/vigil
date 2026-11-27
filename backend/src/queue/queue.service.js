const crypto = require('crypto');
const { Injectable } = require('@nestjs/common');
const PgBoss = require('pg-boss');
const { resolveUrl } = require('../database/data-source');
const config = require('../config');
const { logger } = require('../common/logger');

const QUEUES = {
  // expireInSeconds must exceed the slowest registered check type's own hard timeout (see
  // checks/execute.js's per-type grace period) or pg-boss kills the job before that check's own
  // timeout logic ever gets to produce a clean failure message. webpage_speed's Lighthouse run can
  // take timeoutMs (up to 120000ms by default) + a 130s grace, so 300s covers it with headroom.
  check: { retryLimit: 0, expireInSeconds: 300, retentionMinutes: 30 },
  mailCommand: { retryLimit: 3, retryDelay: 5, retryBackoff: true, expireInSeconds: 120, retentionMinutes: 60 },
};

// pg-boss needs a uuid; hashing monitorId:slot gives the same id on every scheduler, so a slot can never be queued twice
function deterministicUuid(key) {
  const h = crypto.createHash('sha1').update(key).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

@Injectable()
class QueueService {
  constructor() {
    this.boss = new PgBoss({
      connectionString: resolveUrl(), schema: 'pgboss', max: 6,
      supervise: config.hasRole('worker'), schedule: false, migrate: true,
    });
    this.boss.on('error', (err) => logger.error({ err }, 'pg-boss error'));
    this.known = new Set();
  }

  async onModuleInit() {
    await this.boss.start();
    for (const [name, options] of Object.entries(QUEUES)) await this.ensureQueue(name, options);
  }

  async onModuleDestroy() {
    await this.boss.stop({ graceful: true, timeout: 8000 }).catch(() => {});
  }

  async ensureQueue(name, options = QUEUES.check) {
    if (this.known.has(name)) return;
    await this.boss.createQueue(name, options).catch((err) => {
      if (!/already exists/i.test(String(err.message))) throw err;
    });
    this.known.add(name);
  }

  jobId(...parts) {
    return deterministicUuid(parts.join(':'));
  }

  async send(queue, data, options = {}) {
    await this.ensureQueue(queue);
    return this.boss.send(queue, data, options);
  }

  async work(queue, { workers = 2, batchSize = 5 } = {}, handler) {
    await this.ensureQueue(queue);
    for (let i = 0; i < workers; i++) {
      await this.boss.work(queue, { batchSize, pollingIntervalSeconds: 0.5 }, async (jobs) => {
        await Promise.all(jobs.map((job) => handler(job).catch((err) => logger.error({ err, queue }, 'job failed'))));
      });
    }
  }

  async fetch(queue, batchSize) {
    await this.ensureQueue(queue);
    return this.boss.fetch(queue, { batchSize });
  }

  complete(queue, ids) {
    return this.boss.complete(queue, ids);
  }

  async depth() {
    const queues = await this.boss.getQueues();
    const out = {};
    for (const q of queues) out[q.name] = Number(q.queuedCount || 0);
    return out;
  }
}

module.exports = { QueueService, deterministicUuid };

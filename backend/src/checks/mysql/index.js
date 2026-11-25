const mysql = require('mysql2/promise');
const { performance } = require('perf_hooks');
const { z, host, port } = require('../common/schemas');
const { resolveGuarded } = require('../../common/ssrf-guard');
const { pass, fail, failFromError, round, withTimeout } = require('../common/result');

const schema = z.object({
  host, port: port.default(3306), database: z.string().max(100).default(''), user: z.string().max(100), password: z.string().max(500).default(''),
  tls: z.boolean().default(false),
  maxQueryMs: z.number().int().min(1).max(60000).default(1000),
  maxConnectionPercent: z.number().min(1).max(100).default(85),
  maxNewSlowQueries: z.number().int().min(0).optional(),
});

async function run(config, ctx) {
  let conn;
  try {
    const [target] = await resolveGuarded(config.host, { allowPrivate: ctx.allowPrivate });
    const started = performance.now();
    conn = await withTimeout(mysql.createConnection({
      host: target.address, port: config.port, user: config.user, password: config.password, database: config.database || undefined,
      ssl: config.tls ? { servername: config.host, rejectUnauthorized: true } : undefined, connectTimeout: ctx.timeoutMs,
    }), ctx.timeoutMs, 'connecting');
    const connectMs = round(performance.now() - started);
    const q0 = performance.now();
    await conn.query('SELECT 1');
    const queryMs = round(performance.now() - q0);
    const [statusRows] = await conn.query("SHOW GLOBAL STATUS WHERE Variable_name IN ('Threads_connected','Slow_queries','Uptime','Max_used_connections')");
    const [maxRows] = await conn.query("SHOW VARIABLES LIKE 'max_connections'");
    const status = Object.fromEntries(statusRows.map((r) => [r.Variable_name, Number(r.Value)]));
    const maxConnections = Number(maxRows[0]?.Value || 0);
    const connectionPercent = maxConnections ? round((status.Threads_connected / maxConnections) * 100) : 0;
    const slowDelta = ctx.previousMetrics?.slowQueries == null ? 0 : Math.max(0, status.Slow_queries - ctx.previousMetrics.slowQueries);
    const fields = {
      responseMs: round(connectMs + queryMs),
      metrics: { connect: connectMs, queryMs, connections: status.Threads_connected, connectionPercent, slowQueries: status.Slow_queries, newSlowQueries: slowDelta, uptime: status.Uptime },
      details: { maxConnections, maxUsedConnections: status.Max_used_connections },
    };
    if (queryMs > config.maxQueryMs) return fail(`Test query took ${queryMs} ms (limit ${config.maxQueryMs} ms)`, { ...fields, reason: 'timeout' });
    if (connectionPercent > config.maxConnectionPercent) return fail(`Connection use ${connectionPercent}% is above ${config.maxConnectionPercent}%`, { ...fields, reason: 'assertion' });
    if (config.maxNewSlowQueries != null && slowDelta > config.maxNewSlowQueries) return fail(`${slowDelta} new slow queries since the last check`, { ...fields, reason: 'assertion' });
    return pass({ ...fields, message: `MySQL up, ${status.Threads_connected} connection(s), query ${queryMs} ms` });
  } catch (err) {
    return failFromError(err, { reason: err.code === 'ER_ACCESS_DENIED_ERROR' ? 'assertion' : undefined });
  } finally {
    conn?.destroy();
  }
}

module.exports = {
  type: 'mysql', kind: 'pull', group: 'Servers and databases', label: 'MySQL', schema, run,
  secrets: ['password'], defaults: { intervalSec: 60, timeoutMs: 10000 },
};

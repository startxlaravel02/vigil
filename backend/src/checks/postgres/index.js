const { Client } = require('pg');
const { performance } = require('perf_hooks');
const { z, host, port } = require('../common/schemas');
const { resolveGuarded } = require('../../common/ssrf-guard');
const { pass, fail, failFromError, round, withTimeout } = require('../common/result');

const schema = z.object({
  host, port: port.default(5432), database: z.string().max(100).default('postgres'), user: z.string().max(100), password: z.string().max(500).default(''),
  sslMode: z.enum(['disable', 'require', 'verify-full']).default('disable'),
  maxQueryMs: z.number().int().min(1).max(60000).default(1000),
  maxConnectionPercent: z.number().min(1).max(100).default(90),
  maxQuerySeconds: z.number().min(1).max(86400).default(300),
  maxReplicationLagSec: z.number().min(0).max(86400).default(60),
});

const STATS_SQL = `
SELECT
  (SELECT count(*) FROM pg_stat_activity WHERE datname IS NOT NULL)::int AS connections,
  (SELECT setting::int FROM pg_settings WHERE name = 'max_connections') AS max_connections,
  (SELECT count(*) FROM pg_stat_activity WHERE state = 'active' AND pid <> pg_backend_pid())::int AS active,
  (SELECT COALESCE(max(extract(epoch FROM now() - query_start)), 0) FROM pg_stat_activity WHERE state = 'active' AND pid <> pg_backend_pid())::float AS longest_query_sec,
  (SELECT CASE WHEN blks_hit + blks_read = 0 THEN 1 ELSE blks_hit::float / (blks_hit + blks_read) END FROM pg_stat_database WHERE datname = current_database()) AS cache_hit,
  (SELECT deadlocks FROM pg_stat_database WHERE datname = current_database())::int AS deadlocks,
  pg_database_size(current_database())::float AS db_size,
  (SELECT CASE WHEN pg_is_in_recovery() THEN COALESCE(extract(epoch FROM now() - pg_last_xact_replay_timestamp()), 0) ELSE 0 END)::float AS replication_lag`;

function ssl(config) {
  if (config.sslMode === 'disable') return false;
  return { servername: config.host, rejectUnauthorized: config.sslMode === 'verify-full' };
}

async function run(config, ctx) {
  let client;
  try {
    const [target] = await resolveGuarded(config.host, { allowPrivate: ctx.allowPrivate });
    client = new Client({
      host: target.address, port: config.port, user: config.user, password: config.password, database: config.database,
      ssl: ssl(config), connectionTimeoutMillis: ctx.timeoutMs, statement_timeout: ctx.timeoutMs, query_timeout: ctx.timeoutMs,
    });
    const started = performance.now();
    await withTimeout(client.connect(), ctx.timeoutMs, 'connecting');
    const connectMs = round(performance.now() - started);
    const q0 = performance.now();
    await client.query('SELECT 1');
    const queryMs = round(performance.now() - q0);
    const s = (await client.query(STATS_SQL)).rows[0];
    const connectionPercent = round((s.connections / s.max_connections) * 100);
    const metrics = {
      connect: connectMs, queryMs, activeConnections: s.active, connectionPercent, longestQuerySec: round(s.longest_query_sec),
      cacheHitRatio: round(s.cache_hit * 100, 2), deadlocks: s.deadlocks, dbSizeMb: round(s.db_size / 1048576), replicationLagSec: round(s.replication_lag),
    };
    const fields = { responseMs: round(connectMs + queryMs), metrics, details: { connections: s.connections, maxConnections: s.max_connections } };
    if (queryMs > config.maxQueryMs) return fail(`Test query took ${queryMs} ms (limit ${config.maxQueryMs} ms)`, { ...fields, reason: 'timeout' });
    if (connectionPercent > config.maxConnectionPercent) return fail(`Connection use ${connectionPercent}% is above ${config.maxConnectionPercent}%`, { ...fields, reason: 'assertion' });
    if (s.longest_query_sec > config.maxQuerySeconds) return fail(`A query has been running for ${Math.round(s.longest_query_sec)} s`, { ...fields, reason: 'assertion' });
    if (s.replication_lag > config.maxReplicationLagSec) return fail(`Replication lag ${Math.round(s.replication_lag)} s is above ${config.maxReplicationLagSec} s`, { ...fields, reason: 'assertion' });
    return pass({ ...fields, message: `PostgreSQL up, ${s.connections}/${s.max_connections} connections, query ${queryMs} ms` });
  } catch (err) {
    return failFromError(err, { reason: err.code === '28P01' ? 'assertion' : undefined });
  } finally {
    await client?.end().catch(() => {});
  }
}

module.exports = {
  type: 'postgres', kind: 'pull', group: 'Servers and databases', label: 'PostgreSQL', schema, run,
  secrets: ['password'], defaults: { intervalSec: 60, timeoutMs: 10000 },
};

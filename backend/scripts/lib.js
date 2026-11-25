const path = require('path');
const net = require('net');

function canConnect(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (ok) => { socket.destroy(); resolve(ok); };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

function parseDbUrl(url) {
  const u = new URL(url);
  return { host: u.hostname, port: Number(u.port || 5432), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: u.pathname.slice(1) };
}

async function createDatabaseIfMissing(url) {
  const { Client } = require('pg');
  const target = parseDbUrl(url);
  const admin = new Client({ host: target.host, port: target.port, user: target.user, password: target.password, database: 'postgres' });
  try {
    await admin.connect();
    const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [target.database]);
    if (!exists.rowCount) {
      await admin.query(`CREATE DATABASE "${target.database.replace(/"/g, '')}"`);
      console.log(`[db] created database ${target.database}`);
    }
  } catch (err) {
    console.warn(`[db] could not check database "${target.database}": ${err.message}`);
  } finally {
    await admin.end().catch(() => {});
  }
}

// Uses DATABASE_URL when it is reachable, otherwise starts a bundled PostgreSQL in backend/.pgdata (development convenience)
async function ensureDatabase(config) {
  if (config.databaseUrl) {
    const { host, port } = parseDbUrl(config.databaseUrl);
    if (await canConnect(host, port)) {
      await createDatabaseIfMissing(config.databaseUrl);
      return { url: config.databaseUrl, stop: async () => {} };
    }
    console.log(`[db] PostgreSQL is not reachable at ${host}:${port}`);
  }
  return startEmbedded(config);
}

async function startEmbedded(config) {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const dir = path.join(config.rootDir, '.pgdata');
  const port = config.embeddedPgPort;
  const fs = require('fs');
  const fresh = !fs.existsSync(path.join(dir, 'PG_VERSION'));
  const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port, persistent: true, onLog: () => {}, onError: () => {} });
  console.log('[db] starting embedded PostgreSQL (first start downloads nothing, binaries come from npm)...');
  if (fresh) await pg.initialise();
  await pg.start();
  if (fresh) await pg.createDatabase('vigil');
  const url = `postgres://postgres:postgres@localhost:${port}/vigil`;
  return { url, stop: () => pg.stop() };
}

module.exports = { ensureDatabase, canConnect, parseDbUrl };

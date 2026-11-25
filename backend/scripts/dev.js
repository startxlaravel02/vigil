const { spawn, spawnSync } = require('child_process');
const path = require('path');

require('../src/register');
const config = require('../src/config');
const { ensureDatabase } = require('./lib');
const { runMigrations } = require('./migrate');

async function main() {
  const db = await ensureDatabase(config);
  process.env.VIGIL_DATABASE_URL = db.url;
  await runMigrations(db.url);
  const seed = spawnSync(process.execPath, [path.join(__dirname, 'seed.js')], { stdio: 'inherit', env: process.env });
  if (seed.status !== 0) console.warn('[dev] seed step failed, continuing');

  const child = spawn(process.execPath, ['--watch', '-r', './src/register.js', 'src/main.js'], {
    stdio: 'inherit', env: process.env, cwd: path.join(__dirname, '..'),
  });
  const shutdown = async () => { child.kill('SIGTERM'); await db.stop(); process.exit(0); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  child.on('exit', async (code) => { await db.stop(); process.exit(code ?? 0); });
}

main().catch((err) => { console.error(err); process.exit(1); });

require('../src/register');
const config = require('../src/config');
const { ensureDatabase } = require('./lib');

async function runMigrations(url) {
  process.env.VIGIL_DATABASE_URL = url;
  const { buildDataSource } = require('../src/database/data-source');
  const ds = buildDataSource();
  await ds.initialize();
  try {
    if (process.argv[2] === 'revert') await ds.undoLastMigration();
    else {
      const ran = await ds.runMigrations({ transaction: 'each' });
      console.log(ran.length ? `[migrate] applied: ${ran.map((m) => m.name).join(', ')}` : '[migrate] database is up to date');
    }
  } finally {
    await ds.destroy();
  }
}

if (require.main === module) {
  ensureDatabase(config)
    .then(async (db) => { await runMigrations(db.url); await db.stop(); })
    .catch((err) => { console.error(err); process.exit(1); });
}

module.exports = { runMigrations };

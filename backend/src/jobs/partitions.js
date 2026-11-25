const PARTITIONED = ['check_results', 'metric_samples'];
const KEEP_MONTHS = 8;

// Creates the next months' partitions (with tuned autovacuum) and drops those older than the longest plan retention
async function ensurePartitions(db, ahead = 2) {
  for (const table of PARTITIONED) {
    for (let i = -1; i <= ahead; i++) {
      await db.query(
        `DO $$ DECLARE m date := date_trunc('month', now() + make_interval(months => ${i}))::date; name text := '${table}_' || to_char(m, 'YYYY_MM');
         BEGIN
           IF to_regclass(name) IS NULL THEN
             EXECUTE format('CREATE TABLE %I PARTITION OF ${table} FOR VALUES FROM (%L) TO (%L)', name, m::timestamptz, (m + interval '1 month')::timestamptz);
             EXECUTE format('ALTER TABLE %I SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_analyze_scale_factor = 0.02)', name);
           END IF;
         END $$`);
    }
  }
}

async function dropOldPartitions(db) {
  for (const table of PARTITIONED) {
    const rows = await db.query(
      `SELECT c.relname FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid JOIN pg_class p ON p.oid = i.inhparent
       WHERE p.relname = $1 AND c.relname ~ '_[0-9]{4}_[0-9]{2}$'`, [table]);
    const cutoff = new Date();
    cutoff.setUTCMonth(cutoff.getUTCMonth() - KEEP_MONTHS);
    const limit = `${cutoff.getUTCFullYear()}_${String(cutoff.getUTCMonth() + 1).padStart(2, '0')}`;
    for (const { relname } of rows) {
      if (relname.slice(-7) < limit) await db.query(`DROP TABLE IF EXISTS ${relname}`);
    }
  }
}

// Seeds history for demo data: partitions covering [from, to]
async function ensureRange(db, from, to) {
  const months = Math.ceil((new Date(to) - new Date(from)) / (30 * 86400000)) + 1;
  const back = Math.ceil((Date.now() - new Date(from)) / (30 * 86400000));
  for (const table of PARTITIONED) {
    for (let i = -back; i <= months - back; i++) {
      await db.query(
        `DO $$ DECLARE m date := date_trunc('month', now() + make_interval(months => ${i}))::date; name text := '${table}_' || to_char(m, 'YYYY_MM');
         BEGIN IF to_regclass(name) IS NULL THEN
           EXECUTE format('CREATE TABLE %I PARTITION OF ${table} FOR VALUES FROM (%L) TO (%L)', name, m::timestamptz, (m + interval '1 month')::timestamptz);
         END IF; END $$`);
    }
  }
}

module.exports = { ensurePartitions, dropOldPartitions, ensureRange };

const { notFound } = require('./errors');

const TABLES = new Set([
  'projects', 'monitors', 'monitor_groups', 'alert_policies', 'alert_channels', 'incidents', 'status_pages',
  'mail_accounts', 'mail_labels', 'mail_threads', 'mail_messages', 'users', 'locations', 'maintenance_windows',
]);

async function internalId(db, table, orgId, publicId, label) {
  if (!TABLES.has(table)) throw new Error(`internalId: unsupported table ${table}`);
  const scope = table === 'users' ? '' : ' AND org_id = $2';
  const rows = await db.query(`SELECT id FROM ${table} WHERE public_id = $1${scope}`, scope ? [publicId, orgId] : [publicId]);
  if (!rows.length) throw notFound(label || table);
  return rows[0].id;
}

async function internalIds(db, table, orgId, publicIds) {
  if (!publicIds || !publicIds.length) return [];
  if (!TABLES.has(table)) throw new Error(`internalIds: unsupported table ${table}`);
  const rows = await db.query(`SELECT id, public_id FROM ${table} WHERE org_id = $1 AND public_id = ANY($2::uuid[])`, [orgId, publicIds]);
  if (rows.length !== new Set(publicIds).size) throw notFound(table);
  return rows.map((r) => r.id);
}

module.exports = { internalId, internalIds };

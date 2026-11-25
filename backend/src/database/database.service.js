const { Injectable } = require('@nestjs/common');
const { buildDataSource } = require('./data-source');
const { camel, snakeKey } = require('../common/sql');

class Queryable {
  async query(sql, params = []) {
    const res = await this.exec(sql, params);
    res.rows.count = res.rowCount;
    return res.rows;
  }

  async one(sql, params = []) {
    const rows = await this.query(sql, params);
    return rows[0] || null;
  }

  async insertRow(table, data) {
    const keys = Object.keys(data).filter((k) => data[k] !== undefined);
    const cols = keys.map(snakeKey);
    const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`;
    return camel(await this.one(sql, keys.map((k) => this.encode(table, k, data[k]))));
  }

  async updateRow(table, where, patch) {
    const keys = Object.keys(patch).filter((k) => patch[k] !== undefined);
    if (!keys.length) return null;
    const wKeys = Object.keys(where);
    const sets = keys.map((k, i) => `${snakeKey(k)} = $${i + 1}`);
    const conds = wKeys.map((k, i) => `${snakeKey(k)} = $${keys.length + i + 1}`);
    const params = [...keys.map((k) => this.encode(table, k, patch[k])), ...wKeys.map((k) => where[k])];
    return camel(await this.one(`UPDATE ${table} SET ${sets.join(', ')} WHERE ${conds.join(' AND ')} RETURNING *`, params));
  }

  encode(table, key, value) {
    if (value === null || value === undefined) return null;
    const type = this.columnTypes.get(`${table}.${snakeKey(key)}`);
    return type === 'jsonb' ? JSON.stringify(value) : value;
  }
}

class Tx extends Queryable {
  constructor(client, columnTypes) {
    super();
    this.client = client;
    this.columnTypes = columnTypes;
  }

  exec(sql, params) {
    return this.client.query(sql, params);
  }
}

@Injectable()
class DatabaseService extends Queryable {
  constructor() {
    super();
    this.ds = buildDataSource();
    this.columnTypes = new Map();
  }

  async onModuleInit() {
    await this.ds.initialize();
    this.pool = this.ds.driver.master;
    for (const meta of this.ds.entityMetadatas) {
      for (const col of meta.columns) this.columnTypes.set(`${meta.tableName}.${col.databaseName}`, col.type);
    }
  }

  async onModuleDestroy() {
    if (this.ds.isInitialized) await this.ds.destroy();
  }

  exec(sql, params) {
    return this.pool.query(sql, params);
  }

  async tx(fn) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(new Tx(client, this.columnTypes));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  notify(channel, payload) {
    return this.query('SELECT pg_notify($1, $2)', [channel, JSON.stringify(payload)]);
  }
}

module.exports = { DatabaseService };

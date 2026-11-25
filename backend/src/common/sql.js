// Small builder for parameterised WHERE clauses: add('m.type = ?', value) -> m.type = $1
class Where {
  constructor() {
    this.params = [];
    this.parts = [];
  }

  add(condition, ...values) {
    let i = 0;
    this.parts.push(condition.replace(/\?/g, () => {
      this.params.push(values[i++]);
      return `$${this.params.length}`;
    }));
    return this;
  }

  addIf(value, condition, mapper = (v) => v) {
    if (value !== undefined && value !== null && value !== '') this.add(condition, mapper(value));
    return this;
  }

  get sql() {
    return this.parts.length ? `WHERE ${this.parts.join(' AND ')}` : '';
  }

  get and() {
    return this.parts.length ? ` AND ${this.parts.join(' AND ')}` : '';
  }
}

const camelKey = (k) => k.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const snakeKey = (k) => k.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

function camel(row) {
  if (!row) return row;
  const out = {};
  for (const k of Object.keys(row)) out[camelKey(k)] = row[k];
  return out;
}
const camelAll = (rows) => rows.map(camel);

module.exports = { Where, camel, camelAll, camelKey, snakeKey };

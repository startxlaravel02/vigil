const { EntitySchema } = require('typeorm');

const TYPES = {
  i: { type: 'bigint' },
  n: { type: 'int' },
  t: { type: 'text' },
  b: { type: 'boolean' },
  j: { type: 'jsonb' },
  d: { type: 'timestamptz' },
  f: { type: 'double precision' },
  a: { type: 'text', array: true },
  u: { type: 'uuid' },
};

// spec: 'name:type name:type!' — a trailing "!" marks a primary key column; a table without one gets an identity "id"
function defineEntity(name, tableName, spec) {
  const columns = {};
  let hasPk = false;
  for (const token of spec.trim().split(/\s+/)) {
    const [prop, rawType] = token.split(':');
    const isPk = rawType.endsWith('!');
    const def = { ...TYPES[rawType.replace('!', '')], nullable: !isPk };
    if (prop === 'publicId') def.default = () => 'gen_random_uuid()';
    if (prop === 'createdAt') def.createDate = true;
    if (prop === 'updatedAt' && !spec.includes('monitorId:i!')) def.updateDate = true;
    if (isPk) { def.primary = true; hasPk = true; }
    columns[prop] = def;
  }
  if (!hasPk) columns.id = { type: 'bigint', primary: true, generated: 'identity', generatedIdentity: 'ALWAYS' };
  return new EntitySchema({ name, tableName, columns });
}

module.exports = { defineEntity };

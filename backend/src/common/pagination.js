const { z } = require('zod');
const { badRequest } = require('./errors');

const pageQuery = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
};
const keysetQuery = {
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().max(500).optional(),
};
const timeRangeQuery = {
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  interval: z.enum(['auto', 'raw', 'hour', 'day']).default('auto'),
};

const offsetResult = (data, { page, pageSize }, total) => ({
  data,
  meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
});

const limitOffset = ({ page, pageSize }) => `LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;

const encodeCursor = (sortValue, id) =>
  Buffer.from(JSON.stringify([sortValue instanceof Date ? sortValue.toISOString() : sortValue, id])).toString('base64url');

function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const [sortValue, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString());
    if (id === undefined) throw new Error('bad');
    return { sortValue, id };
  } catch {
    throw badRequest('Invalid cursor');
  }
}

// rows must be fetched with limit + 1; sortKey is the camelCase field used as the cursor sort value
function keysetResult(rows, limit, sortKey) {
  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  const last = data[data.length - 1];
  return { data, meta: { hasMore, nextCursor: hasMore && last ? encodeCursor(last[sortKey], last.id) : null } };
}

// sort=-createdAt,name restricted to a whitelist {apiField: 'sql_expression'}
function orderBy(sort, whitelist, fallback) {
  const parts = String(sort || fallback).split(',').filter(Boolean).map((token) => {
    const desc = token.startsWith('-');
    const col = whitelist[desc ? token.slice(1) : token];
    if (!col) throw badRequest(`Cannot sort by "${token.replace('-', '')}"`);
    return `${col} ${desc ? 'DESC' : 'ASC'}`;
  });
  return `ORDER BY ${parts.join(', ')}`;
}

module.exports = {
  pageQuery, keysetQuery, timeRangeQuery, offsetResult, limitOffset,
  encodeCursor, decodeCursor, keysetResult, orderBy,
};

const { z } = require('zod');
const { strict } = require('../common/zod.pipe');
const { pageQuery } = require('../common/pagination');

const uuid = z.string().uuid();

const thresholdSchema = z.object({
  metric: z.string().regex(/^[A-Za-z][\w]{0,40}$/),
  op: z.enum(['>', '>=', '<', '<=', '==']),
  value: z.number(),
  mode: z.enum(['last_n', 'avg_n', 'for_minutes']).default('last_n'),
  n: z.number().int().min(1).max(120).default(3),
  severity: z.enum(['degraded', 'down']).default('degraded'),
});

const common = {
  name: z.string().trim().min(1).max(120),
  projectId: uuid,
  groupId: uuid.nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  config: z.record(z.any()).default({}),
  thresholds: z.array(thresholdSchema).max(10).default([]),
  intervalSec: z.number().int().min(30).max(86400).optional(),
  timeoutMs: z.number().int().min(500).max(120000).optional(),
  locationIds: z.array(uuid).max(8).optional(),
  failureThreshold: z.number().int().min(1).max(10).optional(),
  recoveryThreshold: z.number().int().min(1).max(10).optional(),
  confirm: z.boolean().optional(),
  policyId: uuid.nullable().optional(),
  parentId: uuid.nullable().optional(),
  paused: z.boolean().optional(),
  badgePublic: z.boolean().optional(),
};

const createMonitor = strict({ ...common, type: z.string().max(40) });
const updateMonitor = strict(Object.fromEntries(Object.entries(common).map(([k, v]) => [k, v.optional()])));
const testMonitor = strict({
  type: z.string().max(40), config: z.record(z.any()), timeoutMs: z.number().int().min(500).max(120000).optional(),
  monitorId: uuid.optional(), locationId: uuid.optional(),
});

const listQuery = strict({
  ...pageQuery,
  q: z.string().max(100).optional(),
  status: z.enum(['up', 'degraded', 'down', 'paused', 'maintenance', 'pending']).optional(),
  type: z.string().max(40).optional(),
  projectId: uuid.optional(),
  groupId: uuid.optional(),
  tag: z.string().max(40).optional(),
  locationId: uuid.optional(),
  sort: z.string().max(80).optional(),
});

const bulk = strict({
  ids: z.array(uuid).min(1).max(500),
  action: z.enum(['pause', 'resume', 'delete', 'add_tags', 'remove_tags', 'move']),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  projectId: uuid.optional(),
});

const importBody = strict({
  format: z.enum(['csv', 'openapi', 'har']),
  content: z.string().min(2).max(5000000),
  projectId: uuid,
  commit: z.boolean().default(false),
  selected: z.array(z.number().int().min(0)).max(500).optional(),
});

module.exports = { createMonitor, updateMonitor, testMonitor, listQuery, bulk, importBody, thresholdSchema };

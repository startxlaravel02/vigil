const { z } = require('zod');
const { strict } = require('../common/zod.pipe');
const { pageQuery } = require('../common/pagination');

const roleSchema = z.enum(['admin', 'member', 'viewer']);

module.exports = {
  createOrg: strict({ name: z.string().trim().min(2).max(80) }),
  updateOrg: strict({
    name: z.string().trim().min(2).max(80).optional(),
    timezone: z.string().max(60).optional(),
    enforce2fa: z.boolean().optional(),
  }),
  updateMember: strict({
    role: z.enum(['admin', 'member', 'viewer']).optional(),
    projectScope: z.array(z.string().uuid()).nullable().optional(),
    weeklySummary: z.boolean().optional(),
  }),
  invite: strict({ email: z.string().email().max(200), role: roleSchema }),
  listQuery: strict({ ...pageQuery, q: z.string().max(100).optional() }),
  pageOnly: strict(pageQuery),
  exportQuery: strict({ format: z.enum(['json', 'csv']).default('json'), table: z.string().max(40).optional() }),
};

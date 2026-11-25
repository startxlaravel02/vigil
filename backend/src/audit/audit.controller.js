const { Controller, Get, Bind, Dependencies, Header } = require('@nestjs/common');
const { z } = require('zod');
const { Perm, Auth } = require('../common/auth');
const { ZQuery, strict } = require('../common/zod.pipe');
const { keysetQuery } = require('../common/pagination');
const { AuditService } = require('./audit.service');

const filters = {
  action: z.string().max(60).optional(),
  entityType: z.string().max(60).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
};
const listQuery = strict({ ...keysetQuery, ...filters });
const exportQuery = strict(filters);

@Controller('audit-logs')
@Dependencies(AuditService)
class AuditController {
  constructor(audit) {
    this.audit = audit;
  }

  @Get()
  @Perm('org.admin')
  @Bind(Auth(), ZQuery(listQuery))
  list(auth, q) {
    return this.audit.list(auth.orgId, q);
  }

  @Get('export')
  @Perm('org.admin')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="audit-log.csv"')
  @Bind(Auth(), ZQuery(exportQuery))
  export(auth, q) {
    return this.audit.exportCsv(auth.orgId, q);
  }
}

module.exports = { AuditController };

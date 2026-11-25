const { Controller, Get, Post, Delete, Bind, Dependencies, Header } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm } = require('../common/auth');
const { ZBody, ZQuery, uuidParam, strict } = require('../common/zod.pipe');
const { ReportsService } = require('./reports.service');

const query = strict({
  projectId: z.string().uuid().optional(), period: z.enum(['day', 'week', 'month', 'quarter']).default('week'),
  from: z.string().datetime({ offset: true }).optional(), to: z.string().datetime({ offset: true }).optional(),
});
const schedule = strict({
  projectId: z.string().uuid().nullable().optional(), frequency: z.enum(['daily', 'weekly', 'monthly']), recipients: z.array(z.string().email()).min(1).max(20),
});
const id = uuidParam('id');

@Controller('reports')
@Dependencies(ReportsService)
class ReportsController {
  constructor(svc) {
    this.svc = svc;
  }

  @Get() @Perm('view') @Bind(Auth(), ZQuery(query))
  report(auth, q) { return this.svc.build(auth, q); }

  @Get('csv') @Perm('view') @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="vigil-report.csv"')
  @Bind(Auth(), ZQuery(query))
  csv(auth, q) { return this.svc.csv(auth, q); }

  @Get('print') @Perm('view') @Header('Content-Type', 'text/html; charset=utf-8')
  @Bind(Auth(), ZQuery(query))
  print(auth, q) { return this.svc.html(auth, q); }

  @Get('schedules') @Perm('view') @Bind(Auth())
  schedules(auth) { return this.svc.schedules(auth); }

  @Post('schedules') @Perm('org.admin') @Bind(Auth(), ZBody(schedule))
  createSchedule(auth, body) { return this.svc.createSchedule(auth, body); }

  @Delete('schedules/:id') @Perm('org.admin') @Bind(Auth(), id)
  removeSchedule(auth, sid) { return this.svc.removeSchedule(auth, sid); }

  @Post('schedules/:id/send') @Perm('org.admin') @Bind(Auth(), id)
  sendNow(auth, sid) { return this.svc.sendNow(auth, sid); }
}

module.exports = { ReportsController };

const { Controller, Get, Post, Delete, Bind, Dependencies } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm } = require('../common/auth');
const { ZBody, uuidParam, strict } = require('../common/zod.pipe');
const { MaintenanceApiService } = require('./maintenance-api.service');

const create = strict({
  name: z.string().trim().min(1).max(100), scopeType: z.enum(['monitor', 'group', 'project']), scopeId: z.string().uuid(),
  startsAt: z.string().datetime({ offset: true }).optional(), endsAt: z.string().datetime({ offset: true }).optional(),
  cron: z.string().max(100).optional(), durationMin: z.number().int().min(1).max(10080).optional(), timezone: z.string().max(60).default('UTC'),
});

@Controller('maintenance-windows')
@Dependencies(MaintenanceApiService)
class MaintenanceController {
  constructor(api) {
    this.api = api;
  }

  @Get() @Perm('view') @Bind(Auth())
  list(auth) { return this.api.list(auth); }

  @Post() @Perm('monitor.write') @Bind(Auth(), ZBody(create))
  create(auth, body) { return this.api.create(auth, body); }

  @Delete(':id') @Perm('monitor.write') @Bind(Auth(), uuidParam('id'))
  remove(auth, id) { return this.api.remove(auth, id); }
}

module.exports = { MaintenanceController };

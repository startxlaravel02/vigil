const { Controller, Get, Post, Bind, Dependencies } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm } = require('../common/auth');
const { ZBody, ZQuery, uuidParam, strict } = require('../common/zod.pipe');
const { pageQuery } = require('../common/pagination');
const { IncidentsApiService } = require('./incidents-api.service');

const listQuery = strict({
  ...pageQuery, status: z.enum(['open', 'acknowledged', 'resolved', 'active']).optional(), severity: z.enum(['degraded', 'down']).optional(),
  monitorId: z.string().uuid().optional(), from: z.string().datetime({ offset: true }).optional(), to: z.string().datetime({ offset: true }).optional(),
  q: z.string().max(100).optional(), sort: z.string().max(60).optional(),
});
const id = uuidParam('id');

@Controller('incidents')
@Dependencies(IncidentsApiService)
class IncidentsController {
  constructor(api) {
    this.api = api;
  }

  @Get() @Perm('view') @Bind(Auth(), ZQuery(listQuery))
  list(auth, q) { return this.api.list(auth, q); }

  @Get(':id') @Perm('view') @Bind(Auth(), id)
  get(auth, iid) { return this.api.get(auth, iid); }

  @Post(':id/acknowledge') @Perm('incident.ack') @Bind(Auth(), id)
  ack(auth, iid) { return this.api.acknowledge(auth, iid); }

  @Post(':id/comments') @Perm('incident.ack') @Bind(Auth(), id, ZBody(strict({ body: z.string().trim().min(1).max(4000) })))
  comment(auth, iid, body) { return this.api.comment(auth, iid, body.body); }

  @Post(':id/assign') @Perm('incident.ack') @Bind(Auth(), id, ZBody(strict({ userId: z.string().uuid().nullable() })))
  assign(auth, iid, body) { return this.api.assign(auth, iid, body.userId); }
}

module.exports = { IncidentsController };

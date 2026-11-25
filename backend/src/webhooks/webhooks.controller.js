const { Controller, Get, Post, Patch, Delete, Bind, Dependencies } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm } = require('../common/auth');
const { ZBody, uuidParam, strict } = require('../common/zod.pipe');
const { WebhooksService, EVENTS } = require('./webhooks.service');

const events = z.array(z.enum([...EVENTS, '*'])).min(1);
const create = strict({ url: z.string().url().max(2000).refine((u) => /^https?:\/\//.test(u), 'Must be http(s)'), events });
const update = strict({ url: create.shape.url.optional(), events: events.optional(), active: z.boolean().optional() });
const id = uuidParam('id');

@Controller('webhooks')
@Dependencies(WebhooksService)
class WebhooksController {
  constructor(svc) {
    this.svc = svc;
  }

  @Get() @Perm('org.admin') @Bind(Auth())
  list(auth) { return this.svc.list(auth); }

  @Post() @Perm('org.admin') @Bind(Auth(), ZBody(create))
  create(auth, body) { return this.svc.create(auth, body); }

  @Patch(':id') @Perm('org.admin') @Bind(Auth(), id, ZBody(update))
  update(auth, wid, body) { return this.svc.update(auth, wid, body); }

  @Delete(':id') @Perm('org.admin') @Bind(Auth(), id)
  remove(auth, wid) { return this.svc.remove(auth, wid); }

  @Get(':id/deliveries') @Perm('org.admin') @Bind(Auth(), id)
  deliveries(auth, wid) { return this.svc.deliveries(auth, wid); }

  @Post(':id/ping') @Perm('org.admin') @Bind(Auth(), id)
  ping(auth, wid) { return this.svc.ping(auth, wid); }
}

module.exports = { WebhooksController };

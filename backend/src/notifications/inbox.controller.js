const { Controller, Get, Post, Bind, Dependencies } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm } = require('../common/auth');
const { ZBody, ZQuery, strict } = require('../common/zod.pipe');
const { pageQuery } = require('../common/pagination');
const { InboxService } = require('./inbox.service');

@Controller('notifications')
@Dependencies(InboxService)
class InboxController {
  constructor(inbox) {
    this.inbox = inbox;
  }

  @Get()
  @Perm('view')
  @Bind(Auth(), ZQuery(strict({ ...pageQuery, pageSize: z.coerce.number().int().min(1).max(50).default(15) })))
  list(auth, q) {
    return this.inbox.list(auth, q);
  }

  @Post('read')
  @Perm('view')
  @Bind(Auth(), ZBody(strict({ ids: z.array(z.number().int()).max(100).optional() })))
  read(auth, body) {
    return this.inbox.markRead(auth, body.ids);
  }
}

module.exports = { InboxController };

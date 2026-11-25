const { Controller, Get, Post, Patch, Delete, Bind, Dependencies } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm } = require('../common/auth');
const { ZBody, ZQuery, uuidParam, strict } = require('../common/zod.pipe');
const { MonitorExtrasService } = require('./extras.service');

const uuid = z.string().uuid();
const groupCreate = strict({ projectId: uuid, name: z.string().trim().min(1).max(80), badgePublic: z.boolean().optional() });
const groupUpdate = strict({ name: z.string().trim().min(1).max(80).optional(), badgePublic: z.boolean().optional() });
const templateCreate = strict({ name: z.string().trim().min(1).max(80), type: z.string().max(40), settings: z.record(z.any()) });
const viewCreate = strict({ scope: z.enum(['monitors', 'incidents', 'mailbox']), name: z.string().trim().min(1).max(60), filters: z.record(z.any()) });
const id = uuidParam('id');

@Controller()
@Dependencies(MonitorExtrasService)
class MonitorExtrasController {
  constructor(extras) {
    this.extras = extras;
  }

  @Get('groups') @Perm('view') @Bind(Auth(), ZQuery(strict({ projectId: uuid.optional() })))
  groups(auth, q) { return this.extras.groups(auth, q.projectId); }

  @Post('groups') @Perm('monitor.write') @Bind(Auth(), ZBody(groupCreate))
  createGroup(auth, body) { return this.extras.createGroup(auth, body); }

  @Patch('groups/:id') @Perm('monitor.write') @Bind(Auth(), id, ZBody(groupUpdate))
  updateGroup(auth, gid, body) { return this.extras.updateGroup(auth, gid, body); }

  @Delete('groups/:id') @Perm('monitor.write') @Bind(Auth(), id)
  removeGroup(auth, gid) { return this.extras.removeGroup(auth, gid); }

  @Get('monitor-templates') @Perm('view') @Bind(Auth())
  templates(auth) { return this.extras.templates(auth); }

  @Post('monitor-templates') @Perm('monitor.write') @Bind(Auth(), ZBody(templateCreate))
  createTemplate(auth, body) { return this.extras.createTemplate(auth, body); }

  @Delete('monitor-templates/:id') @Perm('monitor.write') @Bind(Auth(), id)
  removeTemplate(auth, tid) { return this.extras.removeTemplate(auth, tid); }

  @Get('saved-views') @Perm('view') @Bind(Auth(), ZQuery(strict({ scope: z.enum(['monitors', 'incidents', 'mailbox']).optional() })))
  views(auth, q) { return this.extras.views(auth, q.scope); }

  @Post('saved-views') @Perm('view') @Bind(Auth(), ZBody(viewCreate))
  createView(auth, body) { return this.extras.createView(auth, body); }

  @Delete('saved-views/:id') @Perm('view') @Bind(Auth(), id)
  removeView(auth, vid) { return this.extras.removeView(auth, vid); }
}

module.exports = { MonitorExtrasController };

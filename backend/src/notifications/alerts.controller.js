const { Controller, Get, Post, Patch, Delete, Bind, Dependencies } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm } = require('../common/auth');
const { ZBody, ZQuery, uuidParam, strict } = require('../common/zod.pipe');
const { pageQuery } = require('../common/pagination');
const { ChannelsService } = require('./channels.service');
const { PoliciesService } = require('./policies.service');
const { CHANNEL_TYPES } = require('./channels');

const uuid = z.string().uuid();
const channelCreate = strict({ type: z.enum(CHANNEL_TYPES), name: z.string().trim().min(1).max(80), config: z.record(z.any()).default({}) });
const channelUpdate = strict({ name: z.string().trim().min(1).max(80).optional(), config: z.record(z.any()).optional() });
const channelList = strict({ ...pageQuery, type: z.enum(CHANNEL_TYPES).optional() });

const step = z.object({ delayMin: z.number().int().min(0).max(1440), channelIds: z.array(uuid).max(10).default([]), userIds: z.array(uuid).max(20).default([]) });
const quiet = z.object({
  start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/), timezone: z.string().max(60).default('UTC'), allowCritical: z.boolean().default(true),
}).nullable();
const policyFields = {
  name: z.string().trim().min(1).max(80), steps: z.array(step).min(1).max(8), quietHours: quiet.optional(),
  repeatMinutes: z.number().int().min(5).max(1440).nullable().optional(), repeatMax: z.number().int().min(0).max(20).optional(),
};
const policyCreate = strict(policyFields);
const policyUpdate = strict(Object.fromEntries(Object.entries(policyFields).map(([k, v]) => [k, v.optional()])));

@Controller()
@Dependencies(ChannelsService, PoliciesService)
class AlertsController {
  constructor(channels, policies) {
    Object.assign(this, { channels, policies });
  }

  @Get('channels')
  @Perm('view')
  @Bind(Auth(), ZQuery(channelList))
  listChannels(auth, q) {
    return this.channels.list(auth, q);
  }

  @Post('channels')
  @Perm('alert.manage')
  @Bind(Auth(), ZBody(channelCreate))
  createChannel(auth, body) {
    return this.channels.create(auth, body);
  }

  @Patch('channels/:id')
  @Perm('alert.manage')
  @Bind(Auth(), uuidParam('id'), ZBody(channelUpdate))
  updateChannel(auth, id, body) {
    return this.channels.update(auth, id, body);
  }

  @Delete('channels/:id')
  @Perm('alert.manage')
  @Bind(Auth(), uuidParam('id'))
  removeChannel(auth, id) {
    return this.channels.remove(auth, id);
  }

  @Post('channels/:id/test')
  @Perm('alert.manage')
  @Bind(Auth(), uuidParam('id'))
  testChannel(auth, id) {
    return this.channels.test(auth, id);
  }

  @Get('policies')
  @Perm('view')
  @Bind(Auth(), ZQuery(strict(pageQuery)))
  listPolicies(auth, q) {
    return this.policies.list(auth, q);
  }

  @Post('policies')
  @Perm('alert.manage')
  @Bind(Auth(), ZBody(policyCreate))
  createPolicy(auth, body) {
    return this.policies.create(auth, body);
  }

  @Patch('policies/:id')
  @Perm('alert.manage')
  @Bind(Auth(), uuidParam('id'), ZBody(policyUpdate))
  updatePolicy(auth, id, body) {
    return this.policies.update(auth, id, body);
  }

  @Delete('policies/:id')
  @Perm('alert.manage')
  @Bind(Auth(), uuidParam('id'))
  removePolicy(auth, id) {
    return this.policies.remove(auth, id);
  }
}

module.exports = { AlertsController };

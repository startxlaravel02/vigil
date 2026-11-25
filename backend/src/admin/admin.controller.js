const { Controller, Get, Post, Patch, Put, Bind, Dependencies, Param } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, StaffOnly, NoOrg, Public } = require('../common/auth');
const { ZBody, ZQuery, uuidParam, strict } = require('../common/zod.pipe');
const { pageQuery } = require('../common/pagination');
const { AdminService } = require('./admin.service');

const search = strict({ ...pageQuery, q: z.string().max(100).optional(), plan: z.string().max(30).optional() });
const orgUpdate = strict({
  plan: z.string().max(30).optional(), billingStatus: z.enum(['active', 'past_due', 'canceled']).optional(), graceUntil: z.string().datetime({ offset: true }).nullable().optional(),
});
const userUpdate = strict({ status: z.enum(['active', 'suspended']).optional(), isStaff: z.boolean().optional() });
const num = z.number().int().min(0).max(1000000);
const planUpdate = strict({
  name: z.string().max(40).optional(), priceMonthCents: num.optional(), maxMonitors: num.optional(), minIntervalSec: z.number().int().min(10).optional(), maxLocations: num.optional(),
  maxMembers: num.optional(), maxMailboxes: num.optional(), maxStatusPages: num.optional(), retentionDays: num.optional(), maxSendsPerDay: num.optional(),
  channelTypes: z.array(z.string().max(20)).optional(), active: z.boolean().optional(),
});
const id = uuidParam('id');

@Controller()
@Dependencies(AdminService)
class AdminController {
  constructor(svc) {
    this.svc = svc;
  }

  @Public() @Get('public/system')
  publicSystem() { return this.svc.publicSystem(); }

  @Get('admin/overview') @StaffOnly() @NoOrg()
  overview() { return this.svc.overview(); }

  @Get('admin/orgs') @StaffOnly() @NoOrg() @Bind(ZQuery(search))
  orgs(q) { return this.svc.orgs(q); }

  @Get('admin/orgs/:id') @StaffOnly() @NoOrg() @Bind(id)
  org(oid) { return this.svc.org(oid); }

  @Patch('admin/orgs/:id') @StaffOnly() @NoOrg() @Bind(Auth(), id, ZBody(orgUpdate))
  updateOrg(auth, oid, body) { return this.svc.updateOrg(auth, oid, body); }

  @Post('admin/orgs/:id/impersonate') @StaffOnly() @NoOrg() @Bind(Auth(), id)
  impersonate(auth, oid) { return this.svc.impersonate(auth, oid); }

  @Get('admin/users') @StaffOnly() @NoOrg() @Bind(ZQuery(search))
  users(q) { return this.svc.users(q); }

  @Patch('admin/users/:id') @StaffOnly() @NoOrg() @Bind(Auth(), id, ZBody(userUpdate))
  updateUser(auth, uid, body) { return this.svc.updateUser(auth, uid, body); }

  @Get('admin/plans') @StaffOnly() @NoOrg()
  plans() { return this.svc.plans(); }

  @Patch('admin/plans/:code') @StaffOnly() @NoOrg() @Bind(Auth(), Param('code'), ZBody(planUpdate))
  updatePlan(auth, code, body) { return this.svc.updatePlan(auth, code, body); }

  @Get('admin/flags') @StaffOnly() @NoOrg()
  flags() { return this.svc.flags(); }

  @Put('admin/flags/:key') @StaffOnly() @NoOrg() @Bind(Auth(), Param('key'), ZBody(strict({ enabled: z.boolean() })))
  setFlag(auth, key, body) { return this.svc.setFlag(auth, key, body.enabled); }

  @Get('admin/settings') @StaffOnly() @NoOrg()
  settings() { return this.svc.settings(); }

  @Put('admin/settings/announcement') @StaffOnly() @NoOrg() @Bind(Auth(), ZBody(strict({ message: z.string().max(300), level: z.enum(['info', 'warning']).default('info') })))
  announcement(auth, body) { return this.svc.setSetting(auth, 'announcement', body.message ? body : null); }

  @Patch('admin/locations/:id') @StaffOnly() @NoOrg() @Bind(id, ZBody(strict({ region: z.string().max(60).nullable() })))
  updateLocation(lid, body) { return this.svc.updateLocation(lid, body); }

  @Get('admin/system') @StaffOnly() @NoOrg()
  system() { return this.svc.system(); }
}

module.exports = { AdminController };

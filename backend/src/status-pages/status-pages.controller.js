const { Controller, Get, Post, Patch, Put, Delete, Bind, Dependencies } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm } = require('../common/auth');
const { ZBody, ZQuery, uuidParam, strict } = require('../common/zod.pipe');
const { StatusPagesService } = require('./status-pages.service');
const { StatusIncidentsService } = require('./status-incidents.service');

const uuid = z.string().uuid();
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/, 'Use lowercase letters, numbers and dashes');
const domain = z.string().max(253).regex(/^([a-z0-9-]+\.)+[a-z]{2,}$/i, 'Invalid domain').or(z.literal(''));
const component = z.object({ name: z.string().trim().min(1).max(100), description: z.string().max(300).nullable().optional(), monitorId: uuid.optional(), groupId: uuid.optional() })
  .refine((c) => !!c.monitorId !== !!c.groupId, 'Choose either a monitor or a group');
const theme = z.object({ accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), logoUrl: z.string().url().max(500).optional(), dark: z.boolean().optional() });
const pageFields = {
  name: z.string().trim().min(1).max(100), description: z.string().max(500).nullable().optional(), customDomain: domain.optional(),
  theme: theme.optional(), published: z.boolean().optional(), components: z.array(component).max(100).optional(),
};
const create = strict({ ...pageFields, projectId: uuid, slug });
const update = strict({ ...Object.fromEntries(Object.entries(pageFields).map(([k, v]) => [k, v.optional()])), slug: slug.optional() });
const incident = strict({
  kind: z.enum(['incident', 'maintenance']).default('incident'), title: z.string().trim().min(1).max(160), message: z.string().trim().min(1).max(4000),
  impact: z.enum(['none', 'minor', 'major']).default('minor'), startsAt: z.string().datetime({ offset: true }).optional(), endsAt: z.string().datetime({ offset: true }).optional(),
});
const incidentUpdate = strict({ status: z.enum(['investigating', 'identified', 'monitoring', 'in_progress', 'resolved', 'completed']), message: z.string().trim().min(1).max(4000) });
const id = uuidParam('id');

@Controller('status-pages')
@Dependencies(StatusPagesService, StatusIncidentsService)
class StatusPagesController {
  constructor(pages, incidents) {
    Object.assign(this, { pages, incidents });
  }

  @Get() @Perm('view') @Bind(Auth())
  list(auth) { return this.pages.list(auth); }

  @Post() @Perm('status.manage') @Bind(Auth(), ZBody(create))
  create(auth, body) { return this.pages.create(auth, body); }

  @Get(':id') @Perm('view') @Bind(Auth(), id)
  get(auth, pid) { return this.pages.get(auth, pid); }

  @Patch(':id') @Perm('status.manage') @Bind(Auth(), id, ZBody(update))
  update(auth, pid, body) { return this.pages.update(auth, pid, body); }

  @Delete(':id') @Perm('status.manage') @Bind(Auth(), id)
  remove(auth, pid) { return this.pages.remove(auth, pid); }

  @Put(':id/components') @Perm('status.manage') @Bind(Auth(), id, ZBody(strict({ components: z.array(component).max(100) })))
  components(auth, pid, body) { return this.pages.setComponents(auth, pid, body.components); }

  @Get(':id/subscribers') @Perm('view') @Bind(Auth(), id)
  subscribers(auth, pid) { return this.pages.subscribers(auth, pid); }

  @Delete(':id/subscribers') @Perm('status.manage') @Bind(Auth(), id, ZQuery(strict({ email: z.string().email() })))
  removeSubscriber(auth, pid, q) { return this.pages.removeSubscriber(auth, pid, q.email); }

  @Get(':id/incidents') @Perm('view') @Bind(Auth(), id)
  incidentList(auth, pid) { return this.incidents.list(auth, pid); }

  @Post(':id/incidents') @Perm('status.manage') @Bind(Auth(), id, ZBody(incident))
  incidentCreate(auth, pid, body) { return this.incidents.create(auth, pid, body); }

  @Post(':id/incidents/:incidentId/updates') @Perm('status.manage') @Bind(Auth(), id, uuidParam('incidentId'), ZBody(incidentUpdate))
  incidentUpdate(auth, pid, iid, body) { return this.incidents.addUpdate(auth, pid, iid, body); }

  @Delete(':id/incidents/:incidentId') @Perm('status.manage') @Bind(Auth(), id, uuidParam('incidentId'))
  incidentRemove(auth, pid, iid) { return this.incidents.remove(auth, pid, iid); }
}

module.exports = { StatusPagesController };

const { Controller, Get, Post, Patch, Delete, Bind, Dependencies } = require('@nestjs/common');
const { Auth, NoOrg, Req } = require('../common/auth');
const { ZBody, ZQuery, uuidParam } = require('../common/zod.pipe');
const { OrgsService } = require('./orgs.service');
const { MembersService } = require('./members.service');
const { ExportService } = require('./export.service');
const s = require('./orgs.schemas');

@Controller('orgs')
@NoOrg()
@Dependencies(OrgsService, MembersService, ExportService)
class OrgsController {
  constructor(orgs, members, exporter) {
    Object.assign(this, { orgs, members, exporter });
  }

  @Get()
  @Bind(Auth())
  list(auth) {
    return this.orgs.listForUser(auth.userId).then((data) => ({ data }));
  }

  @Post()
  @Bind(Auth(), ZBody(s.createOrg))
  async create(auth, body) {
    const user = await this.orgs.db.one('SELECT id, email, timezone FROM users WHERE id = $1', [auth.userId]);
    return this.orgs.createForUser(auth, user, body.name);
  }

  @Get(':id')
  @Bind(Auth(), uuidParam('id'))
  get(auth, id) {
    return this.orgs.get(auth, id);
  }

  @Patch(':id')
  @Bind(Auth(), uuidParam('id'), ZBody(s.updateOrg))
  update(auth, id, body) {
    return this.orgs.update(auth, id, body);
  }

  @Delete(':id')
  @Bind(Auth(), uuidParam('id'))
  remove(auth, id) {
    return this.orgs.scheduleDeletion(auth, id);
  }

  @Post(':id/cancel-deletion')
  @Bind(Auth(), uuidParam('id'))
  cancelDeletion(auth, id) {
    return this.orgs.cancelDeletion(auth, id);
  }

  @Get(':id/members')
  @Bind(Auth(), uuidParam('id'), ZQuery(s.listQuery))
  listMembers(auth, id, q) {
    return this.members.listMembers(auth, id, q);
  }

  @Patch(':id/members/:userId')
  @Bind(Auth(), uuidParam('id'), uuidParam('userId'), ZBody(s.updateMember))
  updateMember(auth, id, userId, body) {
    return this.members.updateMember(auth, id, userId, body);
  }

  @Delete(':id/members/:userId')
  @Bind(Auth(), uuidParam('id'), uuidParam('userId'))
  removeMember(auth, id, userId) {
    return this.members.removeMember(auth, id, userId);
  }

  @Get(':id/invitations')
  @Bind(Auth(), uuidParam('id'), ZQuery(s.pageOnly))
  listInvitations(auth, id, q) {
    return this.members.listInvitations(auth, id, q);
  }

  @Post(':id/invitations')
  @Bind(Auth(), uuidParam('id'), ZBody(s.invite))
  invite(auth, id, body) {
    return this.members.invite(auth, id, body);
  }

  @Delete(':id/invitations/:invId')
  @Bind(Auth(), uuidParam('id'), uuidParam('invId'))
  revokeInvitation(auth, id, invId) {
    return this.members.revokeInvitation(auth, id, invId);
  }

  @Get(':id/export')
  @Bind(Auth(), uuidParam('id'), ZQuery(s.exportQuery), Req())
  async export(auth, id, q, req) {
    const file = await this.exporter.build(auth, id, q);
    req.res.set({ 'Content-Type': file.type, 'Content-Disposition': `attachment; filename="${file.filename}"` });
    return file.body;
  }
}

module.exports = { OrgsController };

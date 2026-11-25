const { Controller, Get, Post, Patch, Delete, Bind, Dependencies } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm } = require('../common/auth');
const { ZBody, ZQuery, uuidParam, strict } = require('../common/zod.pipe');
const { pageQuery } = require('../common/pagination');
const { ProjectsService } = require('./projects.service');

const listQuery = strict({ ...pageQuery, q: z.string().max(100).optional(), sort: z.string().max(60).optional() });
const createBody = strict({ name: z.string().trim().min(2).max(80), defaultPolicyId: z.string().uuid().nullable().optional() });
const updateBody = strict({ name: z.string().trim().min(2).max(80).optional(), defaultPolicyId: z.string().uuid().nullable().optional() });

@Controller('projects')
@Dependencies(ProjectsService)
class ProjectsController {
  constructor(projects) {
    this.projects = projects;
  }

  @Get()
  @Perm('view')
  @Bind(Auth(), ZQuery(listQuery))
  list(auth, q) {
    return this.projects.list(auth, q);
  }

  @Post()
  @Perm('org.admin')
  @Bind(Auth(), ZBody(createBody))
  create(auth, body) {
    return this.projects.create(auth, body);
  }

  @Get(':id')
  @Perm('view')
  @Bind(Auth(), uuidParam('id'))
  get(auth, id) {
    return this.projects.get(auth, id);
  }

  @Patch(':id')
  @Perm('org.admin')
  @Bind(Auth(), uuidParam('id'), ZBody(updateBody))
  update(auth, id, body) {
    return this.projects.update(auth, id, body);
  }

  @Delete(':id')
  @Perm('org.admin')
  @Bind(Auth(), uuidParam('id'))
  remove(auth, id) {
    return this.projects.remove(auth, id);
  }
}

module.exports = { ProjectsController };

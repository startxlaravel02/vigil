const { Controller, Get, Post, Delete, Bind, Dependencies } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm } = require('../common/auth');
const { ZBody, ZQuery, uuidParam, strict } = require('../common/zod.pipe');
const { pageQuery } = require('../common/pagination');
const { ApiKeysService } = require('./api-keys.service');

const createBody = strict({
  name: z.string().trim().min(2).max(60),
  scopes: z.array(z.enum(['read', 'write', 'ingest'])).min(1).max(3),
});

@Controller('api-keys')
@Dependencies(ApiKeysService)
class ApiKeysController {
  constructor(keys) {
    this.keys = keys;
  }

  @Get()
  @Perm('org.admin')
  @Bind(Auth(), ZQuery(strict(pageQuery)))
  list(auth, q) {
    return this.keys.list(auth, q);
  }

  @Post()
  @Perm('org.admin')
  @Bind(Auth(), ZBody(createBody))
  create(auth, body) {
    return this.keys.create(auth, body);
  }

  @Delete(':id')
  @Perm('org.admin')
  @Bind(Auth(), uuidParam('id'))
  revoke(auth, id) {
    return this.keys.revoke(auth, id);
  }
}

module.exports = { ApiKeysController };

const { Controller, Get, Patch, Delete, Bind, Dependencies } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, NoOrg } = require('../common/auth');
const { ZBody, uuidParam, strict } = require('../common/zod.pipe');
const { passwordSchema } = require('../auth/password');
const { SessionsService } = require('../auth/sessions.service');
const { UsersService } = require('./users.service');

const updateMe = strict({
  name: z.string().trim().min(1).max(80).optional(),
  timezone: z.string().max(60).optional(),
  locale: z.enum(['en', 'ur']).optional(),
  theme: z.enum(['system', 'light', 'dark']).optional(),
  currentPassword: z.string().max(128).optional(),
  newPassword: passwordSchema.optional(),
});

@Controller('me')
@NoOrg()
@Dependencies(UsersService, SessionsService)
class UsersController {
  constructor(users, sessions) {
    Object.assign(this, { users, sessions });
  }

  @Get()
  @Bind(Auth())
  me(auth) {
    return this.users.me(auth);
  }

  @Patch()
  @Bind(Auth(), ZBody(updateMe))
  update(auth, body) {
    return this.users.update(auth, body);
  }

  @Get('sessions')
  @Bind(Auth())
  sessionsList(auth) {
    return this.users.sessionsList(auth);
  }

  @Delete('sessions/:id')
  @Bind(Auth(), uuidParam('id'))
  async revoke(auth, id) {
    await this.sessions.revokeByPublicId(auth.userId, id);
    return { ok: true };
  }
}

module.exports = { UsersController };

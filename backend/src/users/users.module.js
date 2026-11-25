const { Module } = require('@nestjs/common');
const { OrgsModule } = require('../organizations/orgs.module');
const { UsersService } = require('./users.service');
const { UsersController } = require('./users.controller');

@Module({ imports: [OrgsModule], providers: [UsersService], controllers: [UsersController] })
class UsersModule {}

module.exports = { UsersModule };

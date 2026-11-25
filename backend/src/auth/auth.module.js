const { Module, Global } = require('@nestjs/common');
const { APP_GUARD, APP_FILTER } = require('@nestjs/core');
const { OrgsModule } = require('../organizations/orgs.module');
const { AuthService } = require('./auth.service');
const { AuthController } = require('./auth.controller');
const { SessionsService } = require('./sessions.service');
const { TwoFaService } = require('./twofa.service');
const { AuthGuard } = require('./auth.guard');
const { ErrorFilter } = require('../common/errors');

@Global()
@Module({
  imports: [OrgsModule],
  controllers: [AuthController],
  providers: [
    AuthService, SessionsService, TwoFaService, AuthGuard,
    { provide: APP_GUARD, useExisting: AuthGuard },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
  exports: [AuthService, SessionsService, AuthGuard],
})
class AuthModule {}

module.exports = { AuthModule };

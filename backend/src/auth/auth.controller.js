const { Controller, Get, Post, Bind, Dependencies, HttpCode, Res, Param } = require('@nestjs/common');
const { Public, NoOrg, RateLimit, Auth, Req } = require('../common/auth');
const { ZBody } = require('../common/zod.pipe');
const { badRequest } = require('../common/errors');
const { AuthService } = require('./auth.service');
const { TwoFaService } = require('./twofa.service');
const { MembersService } = require('../organizations/members.service');
const { AuthGuard } = require('./auth.guard');
const s = require('./auth.schemas');

const passthrough = () => Res({ passthrough: true });

// Cookie-authenticated routes require a custom header, which a cross-site form cannot send (CSRF defence)
function requireCsrfHeader(req) {
  if (req.headers['x-requested-with'] !== 'vigil') throw badRequest('Missing X-Requested-With header');
}

@Controller('auth')
@Dependencies(AuthService, TwoFaService, MembersService, AuthGuard)
class AuthController {
  constructor(auth, twofa, members, guard) {
    Object.assign(this, { auth, twofa, members, guard });
  }

  @Public()
  @Get('config')
  config() {
    return this.auth.publicConfig();
  }

  @Public()
  @RateLimit('register', 10, 3600)
  @Post('register')
  @Bind(Req(), passthrough(), ZBody(s.register))
  register(req, res, body) {
    return this.auth.register(req, res, body);
  }

  @Public()
  @RateLimit('login', 10, 60)
  @HttpCode(200)
  @Post('login')
  @Bind(Req(), passthrough(), ZBody(s.login))
  login(req, res, body) {
    return this.auth.login(req, res, body);
  }

  @Public()
  @RateLimit('refresh', 60, 60)
  @HttpCode(200)
  @Post('refresh')
  @Bind(Req(), passthrough())
  refresh(req, res) {
    requireCsrfHeader(req);
    return this.auth.refresh(req, res);
  }

  @Public()
  @HttpCode(200)
  @Post('logout')
  @Bind(Req(), passthrough())
  logout(req, res) {
    requireCsrfHeader(req);
    return this.auth.logout(req, res);
  }

  @Public()
  @RateLimit('forgot', 5, 900)
  @HttpCode(200)
  @Post('forgot-password')
  @Bind(ZBody(s.forgot))
  forgot(body) {
    return this.auth.forgotPassword(body.email);
  }

  @Public()
  @RateLimit('reset', 10, 900)
  @HttpCode(200)
  @Post('reset-password')
  @Bind(ZBody(s.reset))
  reset(body) {
    return this.auth.resetPassword(body.token, body.password);
  }

  @Public()
  @HttpCode(200)
  @Post('verify-email')
  @Bind(ZBody(s.token))
  verify(body) {
    return this.auth.verifyEmail(body.token);
  }

  @Public()
  @RateLimit('resend', 5, 900)
  @HttpCode(200)
  @Post('resend-verification')
  @Bind(ZBody(s.resend))
  resend(body) {
    return this.auth.resendVerification(body.email);
  }

  @Public()
  @RateLimit('google', 20, 60)
  @HttpCode(200)
  @Post('google')
  @Bind(Req(), passthrough(), ZBody(s.google))
  google(req, res, body) {
    return this.auth.google(req, res, body.idToken);
  }

  @Public()
  @Get('invitations/:token')
  @Bind(Param('token'))
  describeInvitation(token) {
    return this.members.describeInvitation(token);
  }

  @Public()
  @RateLimit('invite-accept', 20, 900)
  @HttpCode(200)
  @Post('invitations/accept')
  @Bind(Req(), passthrough(), ZBody(s.accept))
  async accept(req, res, body) {
    await this.optionalAuth(req);
    return this.auth.acceptInvitation(req, res, body);
  }

  async optionalAuth(req) {
    const token = this.guard.extractToken(req);
    if (token && !token.startsWith('vgl_')) req.auth = await this.guard.fromJwt(token).catch(() => undefined);
  }

  @NoOrg()
  @Post('2fa/setup')
  @Bind(Auth())
  async setup2fa(auth) {
    const user = await this.auth.db.one('SELECT id, email FROM users WHERE id = $1', [auth.userId]);
    return this.twofa.setup(user);
  }

  @NoOrg()
  @HttpCode(200)
  @Post('2fa/enable')
  @Bind(Auth(), ZBody(s.code))
  enable2fa(auth, body) {
    return this.twofa.enable({ id: auth.userId }, body.code);
  }

  @NoOrg()
  @HttpCode(200)
  @Post('2fa/disable')
  @Bind(Auth(), ZBody(s.disable2fa))
  async disable2fa(auth, body) {
    await this.twofa.disable({ id: auth.userId }, body.password, body.code);
    return { ok: true };
  }
}

module.exports = { AuthController };

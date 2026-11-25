const { Module, Global } = require('@nestjs/common');
const { MailerService } = require('./mailer.service');

@Global()
@Module({ providers: [MailerService], exports: [MailerService] })
class PlatformModule {}

module.exports = { PlatformModule };

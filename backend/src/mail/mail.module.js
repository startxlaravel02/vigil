const { Module } = require('@nestjs/common');
const { MailAccountsService } = require('./accounts.service');
const { MailThreadsService } = require('./threads.service');
const { MailOrganizeService } = require('./organize.service');
const { MailComposeService } = require('./compose.service');
const { MailSyncService } = require('./sync.service');
const { MailController } = require('./mail.controller');

@Module({
  providers: [MailAccountsService, MailThreadsService, MailOrganizeService, MailComposeService, MailSyncService],
  controllers: [MailController],
  exports: [MailOrganizeService],
})
class MailModule {}

module.exports = { MailModule };

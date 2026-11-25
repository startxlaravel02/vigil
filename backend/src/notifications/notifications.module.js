const { Module, Global } = require('@nestjs/common');
const { ChannelsService } = require('./channels.service');
const { PoliciesService } = require('./policies.service');
const { DispatcherService } = require('./dispatcher.service');
const { InboxService } = require('./inbox.service');
const { NotifierService } = require('./notifier.service');
const { AlertsController } = require('./alerts.controller');
const { InboxController } = require('./inbox.controller');

@Global()
@Module({
  providers: [ChannelsService, PoliciesService, DispatcherService, InboxService, NotifierService],
  controllers: [AlertsController, InboxController],
  exports: [DispatcherService, InboxService],
})
class NotificationsModule {}

module.exports = { NotificationsModule };

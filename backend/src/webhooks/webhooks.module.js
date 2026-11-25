const { Module } = require('@nestjs/common');
const { WebhooksService } = require('./webhooks.service');
const { WebhooksController } = require('./webhooks.controller');

@Module({ providers: [WebhooksService], controllers: [WebhooksController] })
class WebhooksModule {}

module.exports = { WebhooksModule };

const { Module } = require('@nestjs/common');
const { ApiKeysService } = require('./api-keys.service');
const { ApiKeysController } = require('./api-keys.controller');

@Module({ providers: [ApiKeysService], controllers: [ApiKeysController] })
class ApiKeysModule {}

module.exports = { ApiKeysModule };

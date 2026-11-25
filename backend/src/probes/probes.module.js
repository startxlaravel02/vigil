const { Module } = require('@nestjs/common');
const { ProbesService } = require('./probes.service');
const { ProbesController } = require('./probes.controller');

@Module({ providers: [ProbesService], controllers: [ProbesController] })
class ProbesModule {}

module.exports = { ProbesModule };

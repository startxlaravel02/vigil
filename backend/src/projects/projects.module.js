const { Module, Global } = require('@nestjs/common');
const { ProjectsService } = require('./projects.service');
const { ProjectsController } = require('./projects.controller');

@Global()
@Module({ providers: [ProjectsService], controllers: [ProjectsController], exports: [ProjectsService] })
class ProjectsModule {}

module.exports = { ProjectsModule };

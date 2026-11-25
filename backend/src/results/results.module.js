const { Module, Global } = require('@nestjs/common');
const { ResultsService } = require('./results.service');
const { RunnerService } = require('./runner.service');
const { PipelineService } = require('./pipeline.service');
const { CheckWorkerService } = require('./check-worker.service');
const { SchedulerService } = require('./scheduler.service');

@Global()
@Module({
  providers: [ResultsService, RunnerService, PipelineService, CheckWorkerService, SchedulerService],
  exports: [ResultsService, RunnerService, PipelineService],
})
class ResultsModule {}

module.exports = { ResultsModule };

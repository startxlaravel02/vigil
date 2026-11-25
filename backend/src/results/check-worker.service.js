const { Injectable, Dependencies } = require('@nestjs/common');
const { QueueService } = require('../queue/queue.service');
const { PipelineService } = require('./pipeline.service');
const config = require('../config');

@Injectable()
@Dependencies(QueueService, PipelineService)
class CheckWorkerService {
  constructor(queue, pipeline) {
    Object.assign(this, { queue, pipeline });
  }

  async onApplicationBootstrap() {
    if (!config.hasRole('worker')) return;
    await this.queue.work('check', { workers: 4, batchSize: 5 }, (job) => this.pipeline.execute(job.data));
  }
}

module.exports = { CheckWorkerService };

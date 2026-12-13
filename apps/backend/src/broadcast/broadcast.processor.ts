import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { BroadcastService } from './broadcast.service';

@Processor('broadcasts')
export class BroadcastProcessor extends WorkerHost {
  constructor(private readonly service: BroadcastService) {
    super();
  }
  async process(
    job: Job<{ id: number; seq: number }, void, string>,
  ): Promise<void> {
    await this.service.step(job.data.id, job.data.seq);
  }
}

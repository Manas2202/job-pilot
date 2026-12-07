import { BullModule, InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, Module, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Job as BullJob, Queue } from 'bullmq';
import { Model } from 'mongoose';
import { APP_CONFIG, Env, runHours, scheduleLabel } from '../config/env';
import { DailyRun, DeadLetter, MODELS } from '../database/schemas';
import { PipelineModule } from '../pipeline/pipeline.module';
import { PipelineService, RunInProgressError } from '../pipeline/pipeline.service';

export const PIPELINE_QUEUE = 'pipeline';

const JOB_OPTS = { attempts: 3, backoff: { type: 'exponential', delay: 60_000 }, removeOnComplete: 50, removeOnFail: 200 };

export function redisConnection(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username || undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: u.pathname.length > 1 ? Number(u.pathname.slice(1)) : undefined,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

@Injectable()
export class SchedulerService implements OnModuleInit {
  private readonly log = new Logger(SchedulerService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly cfg: Env,
    @InjectQueue(PIPELINE_QUEUE) private readonly queue: Queue,
  ) {}

  async onModuleInit() {
    const tz = this.cfg.TZ_NAME;
    // RUN_HOURS (default 07:00, 14:00, 21:00): collect → score → tailor → prep. Results appear in the web app.
    const pattern = `0 ${runHours(this.cfg).join(',')} * * *`;
    await this.queue.upsertJobScheduler('daily-run', { pattern, tz }, { name: 'daily-run', data: { trigger: 'schedule' }, opts: JOB_OPTS });
    await this.queue.removeJobScheduler('watch-responses').catch(() => undefined); // from the Gmail version
    this.log.log(`Schedule registered (${tz}): ${scheduleLabel(this.cfg)} [${pattern}]`);
  }

  /** Queue a run now; the run record is created first so the UI can show it immediately. */
  async enqueue(runId: string) {
    await this.queue.add('daily-run', { trigger: 'manual', runId }, { attempts: 1, removeOnComplete: 50, removeOnFail: 200 });
  }
}

@Processor(PIPELINE_QUEUE, { concurrency: 1, lockDuration: 10 * 60_000 })
export class PipelineProcessor extends WorkerHost {
  private readonly log = new Logger(PipelineProcessor.name);

  constructor(
    private readonly pipeline: PipelineService,
    @InjectModel(MODELS.DailyRun) private readonly runs: Model<DailyRun>,
    @InjectModel(MODELS.DeadLetter) private readonly dead: Model<DeadLetter>,
  ) {
    super();
  }

  async process(job: BullJob<{ trigger?: DailyRun['trigger']; runId?: string }>): Promise<unknown> {
    if (job.name !== 'daily-run') throw new Error(`Unknown job ${job.name}`);
    if (job.data.runId) {
      const run = await this.runs.findById(job.data.runId);
      if (!run) throw new Error(`Run ${job.data.runId} not found`);
      return (await this.pipeline.execute(run)).id;
    }
    try {
      return (await this.pipeline.runDaily(job.data.trigger ?? 'schedule')).id;
    } catch (e) {
      if (e instanceof RunInProgressError) return 'skipped: already running';
      throw e;
    }
  }

  /** After the last retry, park the job in a dead-letter collection so nothing fails silently. */
  @OnWorkerEvent('failed')
  async onFailed(job: BullJob | undefined, err: Error) {
    if (!job) return;
    const max = job.opts.attempts ?? 1;
    this.log.error(`${job.name} failed (attempt ${job.attemptsMade}/${max}): ${err.message}`);
    if (job.attemptsMade >= max) {
      await this.dead.create({ queue: PIPELINE_QUEUE, name: job.name, data: job.data, error: err.stack ?? err.message, attempts: job.attemptsMade });
    }
  }
}

@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (cfg: Env) => ({ connection: redisConnection(cfg.REDIS_URL) }),
    }),
    BullModule.registerQueue({ name: PIPELINE_QUEUE }),
    PipelineModule,
  ],
  providers: [SchedulerService, PipelineProcessor],
  exports: [SchedulerService],
})
export class SchedulerModule {}

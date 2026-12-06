import { DynamicModule, Module } from '@nestjs/common';
import { ApiModule } from './api/api.module';
import { ApplyModule } from './apply/apply.module';
import { ConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { FactBankModule } from './fact-bank/fact-bank.module';
import { JobsModule } from './jobs/jobs.module';
import { LlmModule } from './llm/llm.module';
import { PipelineModule } from './pipeline/pipeline.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { TrackerModule } from './tracker/tracker.module';

@Module({})
export class AppModule {
  /**
   * worker = true: registers the BullMQ schedule and runs the daily pipeline (the server process).
   * http = true: exposes the /api controllers used by the web app.
   * The CLI uses neither (no Redis, no HTTP).
   */
  static register(opts: { worker: boolean; http?: boolean }): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule,
        DatabaseModule,
        FactBankModule,
        LlmModule,
        JobsModule,
        TrackerModule,
        ApplyModule,
        PipelineModule,
        ...(opts.worker ? [SchedulerModule] : []),
        ...(opts.http ? [ApiModule] : []),
      ],
    };
  }
}

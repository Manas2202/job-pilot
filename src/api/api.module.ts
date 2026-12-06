import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController, AuthGuard } from '../auth/auth';
import { PipelineModule } from '../pipeline/pipeline.module';
import { HealthController, ReportsController, RunsController, SettingsController } from './api.controllers';
import { JobsController } from './jobs.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [PipelineModule],
  controllers: [HealthController, AuthController, JobsController, ReportsController, RunsController, SettingsController],
  providers: [ReportsService, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class ApiModule {}

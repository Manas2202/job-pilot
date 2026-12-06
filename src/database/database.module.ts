import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { APP_CONFIG, Env } from '../config/env';
import {
  CompanyBriefSchema,
  DailyRunSchema,
  DeadLetterSchema,
  JobSchema,
  LlmCallSchema,
  MODELS,
  TailoredResumeSchema,
} from './schemas';

const features = MongooseModule.forFeature([
  { name: MODELS.Job, schema: JobSchema },
  { name: MODELS.TailoredResume, schema: TailoredResumeSchema },
  { name: MODELS.CompanyBrief, schema: CompanyBriefSchema },
  { name: MODELS.LlmCall, schema: LlmCallSchema },
  { name: MODELS.DailyRun, schema: DailyRunSchema },
  { name: MODELS.DeadLetter, schema: DeadLetterSchema },
]);

@Global()
@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (cfg: Env) => ({ uri: cfg.MONGO_URI }),
    }),
    features,
  ],
  exports: [features],
})
export class DatabaseModule {}

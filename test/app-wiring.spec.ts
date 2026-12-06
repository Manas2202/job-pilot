import { Global, Module } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { join } from 'path';
import { AppModule } from '../src/app.module';
import { DatabaseModule } from '../src/database/database.module';
import { MODELS } from '../src/database/schemas';
import { PipelineService } from '../src/pipeline/pipeline.service';
import { JobsController } from '../src/api/jobs.controller';
import { ReportsController } from '../src/api/api.controllers';

/** Replaces Mongo with inert fakes so we can check the whole dependency graph resolves. */
@Global()
@Module({
  providers: Object.values(MODELS).map((name) => ({ provide: getModelToken(name), useValue: {} })),
  exports: Object.values(MODELS).map((name) => getModelToken(name)),
})
class FakeDatabaseModule {}

describe('app wiring', () => {
  beforeAll(() => {
    process.env.APP_SECRET = 'test-secret-test-secret';
    process.env.FACT_BANK_PATH = join(__dirname, 'fixtures', 'fact-bank.fixture.json');
  });

  it('resolves every provider and controller (server mode, no worker)', async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule.register({ worker: false, http: true })] })
      .overrideModule(DatabaseModule)
      .useModule(FakeDatabaseModule)
      .compile();
    expect(mod.get(PipelineService)).toBeDefined();
    expect(mod.get(JobsController)).toBeDefined();
    expect(mod.get(ReportsController)).toBeDefined();
    await mod.close();
  });
});

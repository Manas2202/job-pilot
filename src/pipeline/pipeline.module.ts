import { Module } from '@nestjs/common';
import { CollectorsModule } from '../collectors/collectors.module';
import { PrepModule } from '../prep/prep.module';
import { ScoringModule } from '../scoring/scoring.module';
import { TailoringModule } from '../tailoring/tailoring.module';
import { PipelineService } from './pipeline.service';

@Module({
  imports: [CollectorsModule, ScoringModule, TailoringModule, PrepModule],
  providers: [PipelineService],
  exports: [PipelineService, CollectorsModule, ScoringModule, TailoringModule, PrepModule],
})
export class PipelineModule {}

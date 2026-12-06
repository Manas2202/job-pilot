import { Global, Module } from '@nestjs/common';
import { TailoringModule } from '../tailoring/tailoring.module';
import { ApplyService } from './apply.service';

@Global()
@Module({
  imports: [TailoringModule],
  providers: [ApplyService],
  exports: [ApplyService],
})
export class ApplyModule {}

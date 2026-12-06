import { Module } from '@nestjs/common';
import { PrepService } from './prep.service';

@Module({ providers: [PrepService], exports: [PrepService] })
export class PrepModule {}

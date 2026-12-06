import { Global, Module } from '@nestjs/common';
import { FactBankService } from './fact-bank.service';

@Global()
@Module({ providers: [FactBankService], exports: [FactBankService] })
export class FactBankModule {}

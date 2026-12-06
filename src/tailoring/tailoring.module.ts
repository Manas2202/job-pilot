import { Module } from '@nestjs/common';
import { PdfService } from './pdf.service';
import { TailoringService } from './tailoring.service';

@Module({ providers: [TailoringService, PdfService], exports: [TailoringService] })
export class TailoringModule {}

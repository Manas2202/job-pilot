import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import puppeteer, { Browser } from 'puppeteer';
import { APP_CONFIG, Env } from '../config/env';

export function countPdfPages(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
}

@Injectable()
export class PdfService implements OnModuleDestroy {
  private browser?: Browser;

  constructor(@Inject(APP_CONFIG) private readonly cfg: Env) {}

  private async getBrowser(): Promise<Browser> {
    if (!this.browser || !this.browser.connected) {
      this.browser = await puppeteer.launch({
        headless: true,
        executablePath: this.cfg.PUPPETEER_EXECUTABLE_PATH,
        args: ['--no-sandbox', '--disable-dev-shm-usage'],
      });
    }
    return this.browser;
  }

  async render(html: string): Promise<{ pdf: Buffer; pages: number }> {
    const page = await (await this.getBrowser()).newPage();
    try {
      await page.setContent(html, { waitUntil: 'load' });
      const pdf = Buffer.from(await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true }));
      return { pdf, pages: countPdfPages(pdf) };
    } finally {
      await page.close();
    }
  }

  async onModuleDestroy() {
    await this.browser?.close();
  }
}

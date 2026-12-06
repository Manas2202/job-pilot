import 'dotenv/config';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.register({ worker: process.env.WORKER_ENABLED !== 'false', http: true }),
  );
  app.set('trust proxy', 1); // behind Caddy: real client IP for the login rate limit
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();

  // Serve the built React app from the same origin, with SPA fallback for client-side routes.
  const web = resolve(process.env.WEB_DIST ?? 'web/dist');
  if (existsSync(join(web, 'index.html'))) {
    app.useStaticAssets(web, { index: false, maxAge: '1h' });
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(join(web, 'index.html'));
    });
  } else {
    Logger.warn(`No frontend build at ${web} — API only. Run: npm run build:web`, 'Bootstrap');
  }

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  Logger.log(`job-pilot listening on :${port}`, 'Bootstrap');
}

bootstrap().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e);
  process.exit(1);
});

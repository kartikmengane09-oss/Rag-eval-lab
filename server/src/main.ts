import 'dotenv/config';
import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { loadConfig } from './common/config';
import { AllExceptionsFilter } from './common/http-exception.filter';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const app = await NestFactory.create(AppModule);
  // Honor the single reverse proxy in the supplied Compose deployment for per-client limits.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  app.enableCors({ origin: config.corsOrigin.split(',').map((origin) => origin.trim()) });
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );

  await app.listen(config.port, '0.0.0.0');
  Logger.log(`RAG Eval Lab API listening on port ${config.port}`, 'Bootstrap');
}

void bootstrap();

import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.enableCors({
    origin: config.get<string>('WEB_ORIGIN') ?? 'http://localhost:5173',
    credentials: true,
  });
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();

  const port = Number(config.get('API_PORT') ?? 3001);
  await app.listen(port);
  new Logger('Bootstrap').log(`API готово: http://localhost:${port}/api`);
}

void bootstrap();

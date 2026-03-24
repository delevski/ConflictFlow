import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { RedisIoAdapter } from './redis-io.adapter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const redisUrl = process.env.REDIS_URL;
  const redisAdapter = new RedisIoAdapter(app, redisUrl);
  await redisAdapter.connectToRedis();
  app.useWebSocketAdapter(redisAdapter);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  const origin =
    process.env.CORS_ORIGIN?.split(',').map((s) => s.trim()) ?? [
      'http://localhost:3000',
    ];
  app.enableCors({ origin, credentials: true });
  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);
}
bootstrap();

import { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import Redis from 'ioredis';
import { AppModule } from '../../src/app.module';
import { ApiExceptionFilter } from '../../src/common/filters/api-exception.filter';
import { ZodValidationPipe } from '../../src/common/pipes/zod-validation.pipe';
import { NotificationProcessor } from '../../src/notification/notification.processor';
import { BroadcastProcessor } from '../../src/broadcast/broadcast.processor';
import { WhatsappProvider } from '../../src/notification/whatsapp.provider';
import { PrismaService } from '../../src/prisma/prisma.service';
import { REDIS_CLIENT } from '../../src/redis/redis.constants';
import { S3StorageService } from '../../src/storage/s3-storage.service';

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  redis: Redis;
  /** Заглушка очереди `notifications`: jobs не уходят в Redis и не обрабатываются. */
  notificationQueue: { add: jest.Mock };
  broadcastQueue: { add: jest.Mock };
  whatsapp: {
    sendMessage: jest.Mock;
    getStateInstance: jest.Mock;
    checkWhatsapp: jest.Mock;
  };
  /** Заглушка S3: объекты лежат в памяти (`objects`), публичный URL — `https://s3.test/<key>`. */
  s3: {
    objects: Map<string, { body: Buffer; contentType: string }>;
    assertConfigured: jest.Mock;
    putObject: jest.Mock;
    deleteObject: jest.Mock;
    getPublicUrl: (key: string) => string;
  };
  user: { login: string; password: string };
  close: () => Promise<void>;
}

/**
 * Поднимает настоящий AppModule in-process (без порта; supertest сам слушает
 * эфемерный порт). Заменены только внешние зависимости:
 *  - Redis — отдельная логическая БД (`REDIS_DB`), очищается при старте;
 *  - очередь BullMQ и её процессор — заглушки (иначе Worker читал бы реальную
 *    очередь из db 0 dev-Redis);
 *  - Green-API провайдер — мок;
 *  - S3 (`S3StorageService`) — заглушка в памяти, реальный бакет не используется.
 */
export async function createTestApp(): Promise<TestApp> {
  const redis = new Redis({
    host: process.env.REDIS_HOST,
    port: Number(process.env.REDIS_PORT),
    db: Number(process.env.REDIS_DB ?? 15),
  });
  await redis.flushdb();

  const notificationQueue = { add: jest.fn().mockResolvedValue({}) };
  const broadcastQueue = { add: jest.fn().mockResolvedValue({}) };
  const whatsapp = {
    sendMessage: jest.fn(),
    checkWhatsapp: jest.fn().mockResolvedValue(true),
    // вызывается на старте (NotificationService.onModuleInit)
    getStateInstance: jest.fn().mockResolvedValue('authorized'),
  };

  const objects = new Map<string, { body: Buffer; contentType: string }>();
  const s3 = {
    objects,
    assertConfigured: jest.fn(),
    putObject: jest.fn(
      ({
        key,
        body,
        contentType,
      }: {
        key: string;
        body: Buffer;
        contentType: string;
      }) => {
        objects.set(key, { body, contentType });
        return Promise.resolve();
      },
    ),
    deleteObject: jest.fn((key: string) => {
      objects.delete(key);
      return Promise.resolve();
    }),
    getPublicUrl: (key: string) => `https://s3.test/${key}`,
  };

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    // тихий логгер: иначе pino-pretty печатает каждый HTTP-запрос
    .overrideProvider('pino-params')
    .useValue({ pinoHttp: { level: 'silent' } })
    .overrideProvider(REDIS_CLIENT)
    .useValue(redis)
    .overrideProvider(getQueueToken('notifications'))
    .useValue(notificationQueue)
    .overrideProvider(NotificationProcessor)
    .useValue({})
    .overrideProvider(getQueueToken('broadcasts'))
    .useValue(broadcastQueue)
    .overrideProvider(BroadcastProcessor)
    .useValue({})
    .overrideProvider(WhatsappProvider)
    .useValue(whatsapp)
    .overrideProvider(S3StorageService)
    .useValue(s3)
    .compile();

  const app = moduleRef.createNestApplication();
  // Держать в синхроне с bootstrap() в src/main.ts (CORS и логгер тестам не нужны).
  app.use(cookieParser());
  app.useGlobalFilters(
    new ApiExceptionFilter(app.get(HttpAdapterHost).httpAdapter),
  );
  app.useGlobalPipes(new ZodValidationPipe());
  await app.init();

  const prisma = app.get(PrismaService);
  await resetDatabase(prisma);

  const user = {
    login: process.env.TEST_USER_LOGIN as string,
    password: process.env.TEST_USER_PASSWORD as string,
  };
  await prisma.user.create({
    data: {
      login: user.login,
      name: process.env.TEST_USER_NAME as string,
      password: await argon2.hash(user.password, { type: argon2.argon2id }),
    },
  });

  return {
    app,
    prisma,
    redis,
    notificationQueue,
    broadcastQueue,
    whatsapp,
    s3,
    user,
    close: async () => {
      await redis.flushdb();
      await app.close();
      await prisma.$disconnect();
    },
  };
}

/** Очистка всех таблиц (кроме служебной `_prisma_migrations`) между тестами/наборами. */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`,
  );
}

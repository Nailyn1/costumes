import { Module } from '@nestjs/common';
import { SentryModule } from '@sentry/nestjs/setup';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { ClientChildModule } from './client-child/client-child.module';
import { CostumesModule } from './costumes/costumes.module';
import { CostumePhotosModule } from './costume-photos/costume-photos.module';
import { S3Module } from './storage/s3.module';
import { VisitOrderModule } from './visit-order/visit-order.module';
import { QueueModule } from './redis/queue.module';
import { NotificationModule } from './notification/notification.module';
import { BroadcastModule } from './broadcast/broadcast.module';
import { IdempotencyInterceptor } from './redis/redis.idempotency';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { loggerConfigFactory } from './config/logger.config';

@Module({
  imports: [
    SentryModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      // При запуске из корня значения backend/.env имеют приоритет над корневым .env.
      envFilePath: ['apps/backend/.env', '.env'],
    }),
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: loggerConfigFactory,
    }),
    RedisModule,
    PrismaModule,
    QueueModule,
    AuthModule,
    ClientChildModule,
    S3Module,
    CostumesModule,
    CostumePhotosModule,
    VisitOrderModule,
    NotificationModule,
    BroadcastModule,
  ],
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: IdempotencyInterceptor,
    },
  ],
})
export class AppModule {}

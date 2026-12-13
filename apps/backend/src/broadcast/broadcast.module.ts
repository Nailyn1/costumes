import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { BroadcastController } from './broadcast.controller';
import { BroadcastRepository } from './broadcast.repository';
import { BroadcastService } from './broadcast.service';
import { BroadcastProcessor } from './broadcast.processor';
import { VisitOrderModule } from '../visit-order/visit-order.module';
import { NotificationModule } from '../notification/notification.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    AuthModule,
    VisitOrderModule,
    NotificationModule,
    BullModule.registerQueueAsync({
      name: 'broadcasts',
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('REDIS_HOST') ?? 'localhost',
          port: Number(config.get('REDIS_PORT') ?? 6379),
          db: Number(config.get('REDIS_DB') ?? 0),
        },
        defaultJobOptions: {
          attempts: 1,
          removeOnComplete: true,
          removeOnFail: true,
        },
      }),
    }),
  ],
  controllers: [BroadcastController],
  providers: [BroadcastRepository, BroadcastService, BroadcastProcessor],
})
export class BroadcastModule {}

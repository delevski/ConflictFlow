import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AnnotationsModule } from './annotations/annotations.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AnalyticsModule } from './analytics/analytics.module';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { EventsModule } from './events/events.module';
import { IngestModule } from './ingest/ingest.module';
import { PathsModule } from './paths/paths.module';
import { RealtimeModule } from './realtime/realtime.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    AuthModule,
    RealtimeModule,
    EventsModule,
    PathsModule,
    AnnotationsModule,
    AnalyticsModule,
    IngestModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

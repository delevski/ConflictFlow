import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { IngestController } from './ingest.controller';

@Module({
  imports: [EventsModule, RealtimeModule],
  controllers: [IngestController],
})
export class IngestModule {}

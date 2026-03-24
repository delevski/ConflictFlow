import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { PathsController } from './paths.controller';

@Module({
  imports: [EventsModule, RealtimeModule],
  controllers: [PathsController],
})
export class PathsModule {}

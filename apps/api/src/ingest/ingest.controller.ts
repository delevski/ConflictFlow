import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ingestEventsBatchSchema } from '@conflict-flow/shared';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { EventsService } from '../events/events.service';
import { IngestAuthGuard } from './ingest-auth.guard';

@Controller('ingest/v1')
@UseGuards(IngestAuthGuard)
export class IngestController {
  constructor(
    private readonly events: EventsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Post('events')
  async ingest(@Body() body: unknown) {
    const parsed = ingestEventsBatchSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const results: { eventId: string; externalId: string; ok: boolean }[] = [];
    for (const item of parsed.data.events) {
      const { event, isNew } = await this.events.upsertIngestEvent(item);
      if (item.pathCoordinates && item.pathCoordinates.length >= 2) {
        const path = await this.events.replacePathsForEvent(
          event.id,
          item.pathCoordinates,
          'ingest',
        );
        this.realtime.broadcast('path:created', { path });
      }
      if (isNew) {
        this.realtime.broadcast('event:created', { event, by: 'ingest' });
      } else {
        this.realtime.broadcast('event:updated', { event, by: 'ingest' });
      }
      results.push({ eventId: event.id, externalId: item.externalId, ok: true });
    }
    return { ok: true, count: results.length, results };
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { EventsService } from './events.service';

@Controller()
export class EventsController {
  constructor(
    private readonly events: EventsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Get('event-types')
  listTypes() {
    return this.events.listEventTypes();
  }

  @Get('events')
  list(
    @Query('until') until?: string,
    @Query('type') type?: string | string[],
  ) {
    const typeCodes = type
      ? Array.isArray(type)
        ? type
        : type.split(',').map((s) => s.trim())
      : undefined;
    return this.events.findAll({ until, typeCodes });
  }

  @Post('events')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('moderator', 'admin')
  async create(@Body() body: unknown, @Req() req: Request) {
    const user = req.user as { sub: string };
    const ev = await this.events.create(body as never);
    this.realtime.broadcast('event:created', { event: ev, by: user.sub });
    return ev;
  }

  @Patch('events/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('moderator', 'admin')
  async update(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const user = req.user as { sub: string };
    const ev = await this.events.update(id, body as never);
    this.realtime.broadcast('event:updated', { event: ev, by: user.sub });
    return ev;
  }

  @Delete('events/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('moderator', 'admin')
  async remove(@Param('id') id: string, @Req() req: Request) {
    const user = req.user as { sub: string };
    await this.events.remove(id);
    this.realtime.broadcast('event:deleted', { id, by: user.sub });
    return { ok: true };
  }
}

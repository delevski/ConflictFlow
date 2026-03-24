import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { EventsService } from '../events/events.service';

@Controller('paths')
export class PathsController {
  constructor(
    private readonly events: EventsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('moderator', 'admin')
  async create(@Body() body: unknown, @Req() req: Request) {
    const user = req.user as { sub: string };
    const path = await this.events.createPath(body, user.sub);
    this.realtime.broadcast('path:created', { path, by: user.sub });
    return path;
  }
}

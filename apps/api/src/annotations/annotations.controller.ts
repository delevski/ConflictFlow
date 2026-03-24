import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AnnotationsService } from './annotations.service';

@Controller('annotations')
export class AnnotationsController {
  constructor(
    private readonly annotations: AnnotationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Get()
  list() {
    return this.annotations.findAll();
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('moderator', 'admin')
  async create(@Body() body: unknown, @Req() req: Request) {
    const user = req.user as { sub: string };
    const ann = await this.annotations.create(body, user.sub);
    this.realtime.broadcast('annotation:created', {
      annotation: ann,
      by: user.sub,
    });
    return ann;
  }
}

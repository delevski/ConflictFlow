import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

@Injectable()
export class IngestAuthGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const secret = this.config.get<string>('INGEST_SECRET');
    if (!secret) {
      throw new UnauthorizedException('Ingest is not configured');
    }
    const req = context.switchToHttp().getRequest<Request>();
    const auth = req.headers.authorization;
    const bearer = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
    const apiKey = req.headers['x-api-key'];
    const key =
      typeof apiKey === 'string' ? apiKey : Array.isArray(apiKey) ? apiKey[0] : null;
    const token = bearer ?? key;
    if (token !== secret) {
      throw new UnauthorizedException('Invalid ingest credentials');
    }
    return true;
  }
}

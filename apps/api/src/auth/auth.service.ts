import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { JwtPayload, UserRole } from '@conflict-flow/shared';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  issueTokenFromAdminSecret(secret: string) {
    const expected = this.config.get<string>('ADMIN_SECRET');
    if (!expected || secret !== expected) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const payload: JwtPayload = { sub: 'admin-cli', role: 'admin' };
    return {
      accessToken: this.jwt.sign(payload),
      role: payload.role as UserRole,
    };
  }
}

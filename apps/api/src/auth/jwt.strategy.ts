import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { JwtPayload, UserRole } from '@conflict-flow/shared';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private readonly config: ConfigService,
    private readonly db: DatabaseService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    const sub = payload.sub;
    if (!sub) throw new UnauthorizedException();
    let role: UserRole = payload.role ?? 'user';
    const r = await this.db.pool.query<{ role: UserRole }>(
      `SELECT role FROM profiles WHERE user_id = $1`,
      [sub],
    );
    if (r.rows[0]?.role) role = r.rows[0].role;
    return { sub, role };
  }
}

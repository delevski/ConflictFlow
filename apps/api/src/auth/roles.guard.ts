import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@conflict-flow/shared';
import { ROLES_KEY } from './roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;
    const req = context.switchToHttp().getRequest();
    const role: UserRole = req.user?.role ?? 'user';
    const rank: Record<UserRole, number> = {
      user: 0,
      moderator: 1,
      admin: 2,
    };
    const ok = required.some((r) => rank[role] >= rank[r]);
    if (!ok) throw new ForbiddenException('Insufficient role');
    return true;
  }
}

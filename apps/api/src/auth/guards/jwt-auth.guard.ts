import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { IS_PUBLIC_KEY } from '../../common/public.decorator';
import type { RequestUser } from '../../common/current-user.decorator';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<
      Request & { user?: RequestUser; query?: Record<string, unknown> }
    >();
    const header = request.headers.authorization;
    // EventSource не умеет ставить Authorization: только для SSE допускаем ?token=.
    const streamToken =
      /\/portal\/notifications\/stream$/.test(request.path) &&
      typeof request.query?.token === 'string'
        ? request.query.token
        : undefined;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : streamToken;
    if (!token) {
      throw new UnauthorizedException('Требуется авторизация');
    }

    try {
      const payload = await this.jwt.verifyAsync<RequestUser>(token);
      if (!payload?.sub) throw new Error('empty sub');
      request.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException('Недействительный или истёкший токен');
    }
  }
}

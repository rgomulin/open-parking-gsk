import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { CONSENT_EXEMPT_KEY, IS_PUBLIC_KEY } from '../../common/public.decorator';
import type { RequestUser } from '../../common/current-user.decorator';

/**
 * 152-ФЗ: пока pdnConsentAt == null, доступ к личному кабинетуClosed.
 * Исключение — маршруты авторизации и подтверждения согласия.
 */
@Injectable()
export class ConsentGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<{ user?: RequestUser }>();
    if (!request.user?.sub) throw new UnauthorizedException('Требуется авторизация');

    const user = await this.prisma.user.findUnique({ where: { id: request.user.sub } });
    if (!user || !user.isActive) throw new UnauthorizedException('Пользователь не активен');

    // Свежие данные из БД используются всеми последующими guard'ами и контроллерами.
    request.user = {
      sub: user.id,
      role: user.role as RequestUser['role'],
      isMember: user.isMember,
      isOwnerNonMember: user.isOwnerNonMember,
      isStaff: user.isStaff,
      fullName: user.fullName,
      pdnConsentAt: user.pdnConsentAt,
    };

    const exempt = this.reflector.getAllAndOverride<boolean>(CONSENT_EXEMPT_KEY, targets);
    if (exempt) return true;

    if (!user.pdnConsentAt) {
      throw new ForbiddenException({
        code: 'PDN_CONSENT_REQUIRED',
        message: 'Требуется согласие на обработку персональных данных',
      });
    }
    return true;
  }
}

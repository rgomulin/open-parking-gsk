import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { UserRole } from '@gsk/shared';
import type { RequestUser } from '../../common/current-user.decorator';
import { IS_PUBLIC_KEY } from '../../common/public.decorator';

/**
 * Бухгалтер видит только счётчики, платежи, начисления, целевые фонды и настройки.
 * Ограничение на уровне API: скрытые вкладки сами по себе защитой не являются.
 */
const ACCOUNTANT_ALLOWED = [
  /^\/api\/auth\//,
  /^\/api\/settings(?:\/.*)?$/,
  /^\/api\/portal\/(?:summary|spots|invoices|notifications)(?:\/.*)?$/,
  /^\/api\/portal\/meters(?:\/.*)?$/,
  /^\/api\/portal\/billing(?:\/.*)?$/,
  // Спринт 4: бухгалтер не управляет собраниями/доверенностями/документами,
  // но если у него есть своё место, он голосует и просматривает их как пайщик.
  // Админские маршруты (/api/admin/polls, /proxies, /documents) намеренно не разрешены.
  /^\/api\/portal\/polls(?:\/.*)?$/,
  /^\/api\/portal\/proxies(?:\/.*)?$/,
  /^\/api\/portal\/documents(?:\/.*)?$/,
  // Спринт 5: бухгалтер-собственник пользуется кабинетом пайщика (заявки, объявления,
  // свои авто и «Мешает выехать»). Админская модерация (/api/admin/tickets, /api/admin/ads)
  // намеренно не разрешена.
  /^\/api\/portal\/(?:tickets|ads|vehicles)(?:\/.*)?$/,
  // Спринт 7: бухгалтер-собственник видит своё предупреждение и присылает фотоотчёт.
  /^\/api\/portal\/violations(?:\/.*)?$/,
  /^\/api\/admin\/meters(?:\/.*)?$/,
  /^\/api\/admin\/invoices(?:\/.*)?$/,
  /^\/api\/admin\/billing(?:\/.*)?$/,
  /^\/api\/users\/me$/,
];

@Injectable()
export class AccountantScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: RequestUser }>();
    const user = request.user;
    if (user?.role !== UserRole.ACCOUNTANT) return true;
    if (ACCOUNTANT_ALLOWED.some((pattern) => pattern.test(request.path))) return true;

    throw new ForbiddenException(
      'Бухгалтеру доступны только счётчики, платежи, начисления, целевые фонды и настройки',
    );
  }
}

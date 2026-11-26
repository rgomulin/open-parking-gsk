import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { PersonType, UserRole } from '@gsk/shared';

export interface RequestUser {
  sub: string;
  role: UserRole;
  personType: PersonType;
  fullName: string;
  pdnConsentAt: Date | null;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestUser => {
    const request = ctx.switchToHttp().getRequest<{ user: RequestUser }>();
    return request.user;
  },
);

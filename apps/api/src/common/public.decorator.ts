import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const CONSENT_EXEMPT_KEY = 'consentExempt';
/** Маршруты, доступные до подтверждения согласия на обработку ПДн. */
export const ConsentExempt = () => SetMetadata(CONSENT_EXEMPT_KEY, true);

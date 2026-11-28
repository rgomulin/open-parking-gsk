import { Body, Controller, Get, Post } from '@nestjs/common';
import type {
  AuthResponse,
  AuthUser,
  FlashCallChallenge,
  FlashCallRequestDto,
  FlashCallVerifyDto,
  LoginByEmailDto,
  LoginByPhoneDto,
  PdnConsentDto,
} from '@gsk/shared';
import {
  flashCallRequestSchema,
  flashCallVerifySchema,
  loginByEmailSchema,
  loginByPhoneSchema,
  pdnConsentSchema,
} from '@gsk/shared';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { ConsentExempt, Public } from '../common/public.decorator';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Способ входа №1: телефон + пароль. */
  @Public()
  @Post('login/phone')
  loginByPhone(@Body(new ZodPipe(loginByPhoneSchema)) dto: LoginByPhoneDto): Promise<AuthResponse> {
    return this.auth.loginByPhone(dto);
  }

  /** Способ входа №2: email + пароль. */
  @Public()
  @Post('login/email')
  loginByEmail(@Body(new ZodPipe(loginByEmailSchema)) dto: LoginByEmailDto): Promise<AuthResponse> {
    return this.auth.loginByEmail(dto);
  }

  /** Способ входа №3: звонок-сброс в режиме эмуляции (реальный шлюз не подключён). */
  @Public()
  @Post('flash-call/request')
  requestFlashCall(
    @Body(new ZodPipe(flashCallRequestSchema)) dto: FlashCallRequestDto,
  ): Promise<FlashCallChallenge> {
    return this.auth.requestFlashCall(dto);
  }

  @Public()
  @Post('flash-call/verify')
  verifyFlashCall(
    @Body(new ZodPipe(flashCallVerifySchema)) dto: FlashCallVerifyDto,
  ): Promise<AuthResponse> {
    return this.auth.verifyFlashCall(dto);
  }

  @Get('me')
  @ConsentExempt()
  me(@CurrentUser() user: RequestUser): Promise<AuthUser> {
    return this.auth.getMe(user.sub);
  }

  @Post('consent')
  @ConsentExempt()
  consent(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(pdnConsentSchema)) _dto: PdnConsentDto,
  ): Promise<AuthUser> {
    return this.auth.acceptConsent(user.sub);
  }
}

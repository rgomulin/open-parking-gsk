import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { Public } from '../common/public.decorator';
import { MaxService } from './max.service';

/** Публичный webhook MAX: секрет проверяется сразу, обработка — асинхронно. */
@Public()
@Controller('integrations/max')
export class MaxWebhookController {
  constructor(private readonly max: MaxService) {}

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  webhook(
    @Headers('x-max-bot-api-secret') secret: string | string[] | undefined,
    @Body() body: unknown,
  ): { ok: boolean } {
    if (!this.max.isValidSecret(secret)) throw new UnauthorizedException();
    void this.max.handleUpdate(body).catch(() => undefined);
    return { ok: true };
  }
}

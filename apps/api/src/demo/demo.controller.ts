import { Controller, Get, Headers, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { Public } from '../common/public.decorator';
import { DemoService, type DemoStatus } from './demo.service';

/**
 * Публичные демо-ручки: статус без авторизации, сброс — по флагу DEMO_MODE
 * и необязательному заголовку x-demo-token (проверяется в DemoService).
 */
@Public()
@Controller('demo')
export class DemoController {
  constructor(private readonly demo: DemoService) {}

  @Get('status')
  status(): DemoStatus {
    return this.demo.getStatus();
  }

  @Post('reset')
  @HttpCode(HttpStatus.OK)
  reset(@Headers('x-demo-token') token: string | string[] | undefined): Promise<{ ok: true }> {
    return this.demo.reset(Array.isArray(token) ? token[0] : token);
  }
}

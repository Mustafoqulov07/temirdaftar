import { Controller, Post, Req, Res, Headers, HttpCode, HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import { TelegramService } from './telegram.service';

@Controller('telegram')
export class TelegramController {
  constructor(private readonly telegramService: TelegramService) {}

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Req() req: Request,
    @Res() res: Response,
    @Headers('x-telegram-bot-api-secret-token') secretToken?: string,
  ) {
    const configuredSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
    if (configuredSecret && secretToken !== configuredSecret) {
      return res.status(HttpStatus.FORBIDDEN).send('forbidden');
    }

    try {
      await this.telegramService.handleUpdate(req.body);
    } catch (err) {
      // Do not leak details; Telegram only needs 200 to stop retries.
      console.error('Webhook qayta ishlashda xatolik:', err);
    }

    return res.status(HttpStatus.OK).send('ok');
  }
}

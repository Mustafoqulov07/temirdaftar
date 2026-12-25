import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  forwardRef,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { OtpService, OtpPurpose } from './otp.service';
import { AuthService } from '../auth/auth.service';
import { setAuthCookies, setMobileRefreshTokenHeader } from '../auth/auth-cookies';
import { RequestOtpDto } from './dto/request-otp.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { ResetPasswordOtpDto } from './dto/reset-password-otp.dto';

@Controller('otp')
export class OtpController {
  constructor(
    private otpService: OtpService,
    @Inject(forwardRef(() => AuthService)) private authService: AuthService,
  ) {}

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('request')
  @HttpCode(HttpStatus.OK)
  async request(@Body() dto: RequestOtpDto) {
    return this.otpService.requestOtp(dto.phoneNumber, dto.purpose as OtpPurpose);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  async verify(
    @Req() req: Request,
    @Body() dto: VerifyOtpDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.otpService.verifyOtp(dto.otpId, dto.code);
    if (!result.valid) {
      const err = result.code === 'TOO_MANY_ATTEMPTS'
        ? new HttpException(result.message || 'Juda koʻp urinish.', HttpStatus.TOO_MANY_REQUESTS)
        : new BadRequestException(result.message || 'Kod notoʻgʻri.');
      throw err;
    }

    // LOGIN maqsadi: kod to'g'ri bo'lsa — foydalanuvchini tizimga kiritamiz
    if (result.purpose === 'LOGIN' && result.phone) {
      const tokens = await this.authService.loginByOtp(result.phone);
      setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
      setMobileRefreshTokenHeader(req, res, tokens.refreshToken);
      return {
        verified: true,
        token: tokens.accessToken,
        accessToken: tokens.accessToken,
        user: tokens.user,
        store: tokens.store,
      };
    }

    return { verified: true };
  }

  /**
   * Parolni tiklash — PASSWORD_RESET OTP orqali.
   * Kod tasdiqlanganda DARHOL yangi parol o'rnatiladi (yakka so'rovda yakunlanadi).
   */
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordOtpDto) {
    const result = await this.otpService.verifyOtp(dto.otpId, dto.code);
    if (!result.valid) {
      const err = result.code === 'TOO_MANY_ATTEMPTS'
        ? new HttpException(result.message || 'Juda koʻp urinish.', HttpStatus.TOO_MANY_REQUESTS)
        : new BadRequestException(result.message || 'Kod notoʻgʻri.');
      throw err;
    }

    if (result.purpose !== 'PASSWORD_RESET' || !result.phone) {
      throw new ConflictException('Bu kod parolni tiklash uchun emas.');
    }

    await this.authService.setPasswordAfterOtp(result.phone, dto.newPassword);
    return { success: true, message: 'Parolingiz muvaffaqiyatli yangilandi. Endi yangi parol bilan kiring.' };
  }
}

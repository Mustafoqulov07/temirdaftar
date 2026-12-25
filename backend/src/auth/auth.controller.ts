import { Body, Controller, Post, Get, Patch, HttpCode, HttpStatus, UseGuards, Res, Req } from '@nestjs/common';
import type { Response, Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { GetUser, UserSession } from './decorators/get-user.decorator';
import {
  clearAuthCookies,
  setAuthCookies,
  setMobileRefreshTokenHeader,
} from './auth-cookies';
import { REFRESH_RATE_LIMIT, RATE_LIMIT_TTL_MS } from '../common/rate-limit.config';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(@Req() req: Request, @Body() dto: RegisterDto, @Res() res: Response) {
    const result = await this.authService.register(dto);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    setMobileRefreshTokenHeader(req, res, result.refreshToken);
    return res.json({
      token: result.accessToken,
      accessToken: result.accessToken,
      user: result.user,
      store: result.store,
      message: 'Registration successful'
    });
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Req() req: Request, @Body() dto: LoginDto, @Res() res: Response) {
    const result = await this.authService.login(dto);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    setMobileRefreshTokenHeader(req, res, result.refreshToken);
    return res.json({
      token: result.accessToken,
      accessToken: result.accessToken,
      user: result.user,
      store: result.store,
      message: 'Login successful'
    });
  }

  @Post('telegram')
  @HttpCode(HttpStatus.OK)
  async loginTelegram(@Req() req: Request, @Body('initData') initData: string, @Res() res: Response) {
    const result: any = await this.authService.loginTelegram(initData);
    if (result.isNew) {
      return res.json(result);
    }
    setAuthCookies(res, result.accessToken, result.refreshToken);
    setMobileRefreshTokenHeader(req, res, result.refreshToken);
    return res.json({
      token: result.accessToken,
      accessToken: result.accessToken,
      user: result.user,
      store: result.store,
      message: 'Login successful'
    });
  }

  @Throttle({ default: { limit: REFRESH_RATE_LIMIT, ttl: RATE_LIMIT_TTL_MS } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refreshTokens(
    @Req() req: Request,
    @Body('refreshToken') bodyRefreshToken: string | undefined,
    @Res() res: Response,
  ) {
    // Web client cookie orqali, mobil client esa body orqali yuboradi
    const refreshToken = (req.cookies as any)?.refreshToken || bodyRefreshToken;
    const result = await this.authService.refreshTokens(refreshToken);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    setMobileRefreshTokenHeader(req, res, result.refreshToken);
    return res.json({
      token: result.accessToken,
      accessToken: result.accessToken,
      message: 'Token refreshed',
    });
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  getProfile(@GetUser() session: UserSession) {
    return this.authService.getProfile(session.userId);
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  updateProfile(
    @GetUser() session: UserSession,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.authService.updateProfile(session.userId, dto);
  }

  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.phoneNumber);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.phoneNumber, dto.code, dto.newPassword);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() req: Request,
    @Body('refreshToken') bodyRefreshToken: string | undefined,
    @Res() res: Response,
  ) {
    const refreshToken = (req.cookies as any)?.refreshToken || bodyRefreshToken;
    await this.authService.logout(refreshToken);
    clearAuthCookies(res);
    res.json({ message: 'Sessiya tugadi' });
  }
}

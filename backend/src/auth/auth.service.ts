import { ConflictException, Injectable, UnauthorizedException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import * as bcrypt from 'bcrypt';
import { createHmac, randomUUID } from 'crypto';

import { TelegramService } from '../telegram/telegram.service';
import { getRefreshSecret, hashRefreshToken, isLegacyTokenRevoked, refreshTokenExpiry } from './refresh-token.util';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private telegramService: TelegramService,
  ) {}

  async register(dto: RegisterDto) {
    const existingUser = await this.prisma.user.findUnique({
      where: { phoneNumber: dto.phoneNumber },
    });

    if (existingUser) {
      throw new ConflictException('Bu telefon raqam orqali allaqachon roʻyxatdan oʻtilgan');
    }

    if (dto.telegramId) {
      const existingTelegram = await this.prisma.user.findUnique({
        where: { telegramId: dto.telegramId },
      });
      if (existingTelegram) {
        throw new ConflictException('Ushbu Telegram hisobi allaqachon boshqa profilga bogʻlangan');
      }
    }

    const passwordHash = dto.password
      ? await bcrypt.hash(dto.password, 10)
      : await bcrypt.hash(Math.random().toString(36).substring(2), 10);

    // Baza butunligi uchun tranzaksiyadan foydalanamiz
    const { user, store } = await this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          phoneNumber: dto.phoneNumber,
          fullName: dto.fullName,
          passwordHash,
          telegramId: dto.telegramId || null,
        },
      });

      const newStore = await tx.store.create({
        data: {
          name: dto.storeName,
          userId: newUser.id,
        },
      });

      return { user: newUser, store: newStore };
    });

    const tokens = await this.createTokenPair(user, store.id);

    // Web frontend login/register javobidan user va store'ni kutadi.
    // Bu nozik ma'lumot emas (faqat id, ism, rol) — cookie/lokatsiyasiz ham xavfsiz.
    return {
      ...tokens,
      user: {
        id: user.id,
        phoneNumber: user.phoneNumber,
        fullName: user.fullName,
        role: user.role || 'USER',
      },
      store: {
        id: store.id,
        name: store.name,
      },
    };
  }

  private getBlockedException() {
    const supportPhone = (
      process.env.SUPPORT_PHONE ||
      process.env.SUPER_ADMIN_PHONE ||
      process.env.ADMIN_PHONE ||
      ''
    ).trim();

    const supportTelegram = (
      process.env.ADMIN_TELEGRAM_USERNAME ||
      process.env.SUPPORT_TELEGRAM ||
      ''
    ).trim();

    return new UnauthorizedException({
      message: 'Sizning profilingiz bloklangan. Iltimos, administrator bilan bogʻlaning.',
      isBlocked: true,
      supportPhone,
      supportTelegram,
    });
  }

  private async createTokenPair(
    user: { id: string; phoneNumber: string; role?: string },
    storeId: string | null,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const payload = {
      sub: user.id,
      storeId: storeId || null,
      role: user.role || 'USER',
    };

    const accessToken = this.jwtService.sign(payload, {
      expiresIn: '1h',
    });

    const refreshSecret = getRefreshSecret();
    const sessionId = randomUUID();
    const refreshToken = this.jwtService.sign(
      { sub: user.id, tokenType: 'refresh', sid: sessionId, jti: randomUUID() },
      {
        secret: refreshSecret,
        expiresIn: '30d',
      },
    );

    // Only the hash is stored; the raw refresh token is returned to the caller.
    await tx.refreshToken.create({
      data: {
        id: sessionId,
        tokenHash: hashRefreshToken(refreshToken),
        userId: user.id,
        expiresAt: refreshTokenExpiry(),
      },
    });

    return {
      accessToken,
      refreshToken,
      token: accessToken,
    };
  }

  /** OTP (LOGIN maqsadi) tasdiqlanganda chaqiriladi — parolsiz kirish */
  async loginByOtp(phoneNumber: string) {
    const user = await this.prisma.user.findUnique({
      where: { phoneNumber },
      include: { store: true },
    });

    if (!user || (!user.store && user.role !== 'SUPER_ADMIN')) {
      throw new UnauthorizedException('Foydalanuvchi topilmadi');
    }

    if (user.isBlocked) {
      throw this.getBlockedException();
    }

    const tokens = await this.createTokenPair(user, user.store ? user.store.id : null);

    return {
      ...tokens,
      user: {
        id: user.id,
        phoneNumber: user.phoneNumber,
        fullName: user.fullName,
        role: user.role || 'USER',
      },
      store: user.store
        ? {
            id: user.store.id,
            name: user.store.name,
          }
        : null,
    };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { phoneNumber: dto.phoneNumber },
      include: { store: true },
    });

    if (!user || (!user.store && user.role !== 'SUPER_ADMIN')) {
      throw new UnauthorizedException('Telefon raqam yoki parol notoʻgʻri');
    }

    if (user.isBlocked) {
      throw this.getBlockedException();
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Telefon raqam yoki parol notoʻgʻri');
    }

    const tokens = await this.createTokenPair(user, user.store ? user.store.id : null);

    return {
      ...tokens,
      user: {
        id: user.id,
        phoneNumber: user.phoneNumber,
        fullName: user.fullName,
        role: user.role || 'USER',
      },
      store: user.store
        ? {
            id: user.store.id,
            name: user.store.name,
          }
        : null,
    };
  }

  verifyTelegramInitData(initDataString: string): { id: string; fullName: string } | null {
    const rawBotToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!rawBotToken) {
      // Agar token o'rnatilmagan bo'lsa, xatolik beramiz yoki log qilamiz
      console.warn('TELEGRAM_BOT_TOKEN .env faylida sozlanmagan');
      return null;
    }
    const botToken = rawBotToken.trim();

    try {
      const params = new URLSearchParams(initDataString);
      const hash = params.get('hash');
      if (!hash) return null;

      // Replay Attack'dan himoyalanish uchun auth_date tekshiruvi (24 soatlik limit)
      const authDate = params.get('auth_date');
      if (!authDate) return null;
      const authTimestamp = parseInt(authDate, 10);
      const currentTimestamp = Math.floor(Date.now() / 1000);
      if (currentTimestamp - authTimestamp > 86400) {
        console.warn('Telegram initData muddati oʻtgan (24 soatdan koʻp vaqt oʻtgan)');
        return null;
      }

      params.delete('hash');
      const keys = Array.from(params.keys()).sort();
      const dataCheckString = keys
        .map((key) => `${key}=${params.get(key)}`)
        .join('\n');

      const secretKey = createHmac('sha256', 'WebAppData')
        .update(botToken)
        .digest();

      const generatedHash = createHmac('sha256', secretKey)
        .update(dataCheckString)
        .digest('hex');

      if (generatedHash !== hash) {
        return null;
      }

      const userParam = params.get('user');
      if (!userParam) return null;

      const telegramUser = JSON.parse(userParam);
      const fullName = [telegramUser.first_name, telegramUser.last_name]
        .filter(Boolean)
        .join(' ');

      return {
        id: telegramUser.id.toString(),
        fullName: fullName || telegramUser.username || 'Foydalanuvchi',
      };
    } catch (e) {
      console.error('Telegram initData verifikatsiyasida xatolik:', e);
      return null;
    }
  }

  async loginTelegram(initData: string) {
    const telegramUser = this.verifyTelegramInitData(initData);
    if (!telegramUser) {
      throw new UnauthorizedException('Telegram maʼlumotlari haqiqiy emas yoki muddati oʻtgan');
    }

    const user = await this.prisma.user.findUnique({
      where: { telegramId: telegramUser.id },
      include: { store: true },
    });

    if (!user || (!user.store && user.role !== 'SUPER_ADMIN')) {
      return {
        isNew: true,
        telegramId: telegramUser.id,
        fullName: telegramUser.fullName,
      };
    }

    if (user.isBlocked) {
      throw this.getBlockedException();
    }

    const tokens = await this.createTokenPair(user, user.store ? user.store.id : null);

    return {
      ...tokens,
      user: {
        id: user.id,
        phoneNumber: user.phoneNumber,
        fullName: user.fullName,
        role: user.role || 'USER',
      },
      store: user.store
        ? {
            id: user.store.id,
            name: user.store.name,
          }
        : null,
    };
  }

  async refreshTokens(refreshToken: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token talab qilinadi');
    }

    let payload: any;
    try {
      const refreshSecret = getRefreshSecret();
      payload = this.jwtService.verify(refreshToken, { secret: refreshSecret });
    } catch {
      throw new UnauthorizedException('Refresh token muddati tugagan yoki yaroqsiz');
    }

    if (payload?.tokenType !== 'refresh' || !payload.sub) {
      throw new UnauthorizedException('Yaroqsiz refresh token');
    }

    const tokenHash = hashRefreshToken(refreshToken);
    const now = new Date();

    // Best-effort cleanup; it must never block or break refresh/login.
    void this.cleanupExpiredRefreshTokens().catch(() => {});

    // Existing DB-backed session.
    const existing = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (existing) {
      if (existing.userId !== payload.sub) {
        throw new UnauthorizedException('Yaroqsiz refresh token');
      }
      if (payload.sid && existing.id !== payload.sid) {
        throw new UnauthorizedException('Yaroqsiz refresh token');
      }
      if (existing.revokedAt || existing.expiresAt <= now) {
        throw new UnauthorizedException('Refresh token bekor qilingan yoki muddati tugagan');
      }

      // Claim first, outside the replacement transaction. A later failure cannot
      // roll this claim back, so the old token cannot be reused.
      const claimed = await this.prisma.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now },
      });
      if (claimed.count !== 1) {
        throw new UnauthorizedException('Refresh token allaqachon ishlatilgan');
      }

      try {
        return await this.prisma.$transaction(async (tx) => {
          const user = await tx.user.findUnique({
            where: { id: payload.sub },
            include: { store: true },
          });

          if (!user) {
            throw new UnauthorizedException('Foydalanuvchi topilmadi');
          }

          if (user.isBlocked) {
            throw this.getBlockedException();
          }

          const tokens = await this.createTokenPair(user, user.store?.id || null, tx);

          return {
            ...tokens,
            user: {
              id: user.id,
              phoneNumber: user.phoneNumber,
              fullName: user.fullName,
              role: user.role || 'USER',
            },
            store: user.store
              ? {
                  id: user.store.id,
                  name: user.store.name,
                }
              : null,
          };
        });
      } catch (err: any) {
        if (err instanceof UnauthorizedException) {
          throw err;
        }
        throw err;
      }
    }

    // New-format tokens always have a DB row. A missing row with `sid`
    // means the session was removed or never issued.
    if (payload.sid) {
      throw new UnauthorizedException('Refresh token topilmadi');
    }

    // Backward compatibility for sessions issued before the session table
    // was introduced: accept once, record the old token as revoked, and
    // issue a new DB-backed token. A user-level revocation timestamp still
    // invalidates legacy tokens after password change/reset.
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) {
      throw new UnauthorizedException('Foydalanuvchi topilmadi');
    }
    if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat)) {
      throw new UnauthorizedException('Yaroqsiz refresh token');
    }
    if (isLegacyTokenRevoked(payload.iat, user.refreshTokensRevokedAt)) {
      throw new UnauthorizedException('Refresh token bekor qilingan');
    }
    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= now.getTime()) {
      throw new UnauthorizedException('Refresh token muddati tugagan');
    }

    const inserted = await this.prisma.refreshToken.createMany({
      data: [
        {
          tokenHash,
          userId: payload.sub,
          expiresAt: new Date(payload.exp * 1000),
          revokedAt: now,
        },
      ],
      skipDuplicates: true,
    });
    if (inserted.count !== 1) {
      throw new UnauthorizedException('Refresh token allaqachon ishlatilgan');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const fullUser = await tx.user.findUnique({
          where: { id: payload.sub },
          include: { store: true },
        });

        if (!fullUser) {
          throw new UnauthorizedException('Foydalanuvchi topilmadi');
        }

        if (fullUser.isBlocked) {
          throw this.getBlockedException();
        }

        const tokens = await this.createTokenPair(fullUser, fullUser.store?.id || null, tx);

        return {
          ...tokens,
          user: {
            id: fullUser.id,
            phoneNumber: fullUser.phoneNumber,
            fullName: fullUser.fullName,
            role: fullUser.role || 'USER',
          },
          store: fullUser.store
            ? {
                id: fullUser.store.id,
                name: fullUser.store.name,
              }
            : null,
        };
      });
    } catch (err: any) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw err;
    }
  }

  /** Revokes the presented refresh token. Unknown/invalid tokens are ignored. */
  async logout(refreshToken?: string): Promise<void> {
    if (!refreshToken) return;

    const tokenHash = hashRefreshToken(refreshToken);
    const existing = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (existing) {
      if (!existing.revokedAt) {
        await this.prisma.refreshToken.updateMany({
          where: { id: existing.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return;
    }

    // Legacy token without a DB row: persist a revoked row so it cannot be
    // rotated later. Invalid tokens are simply ignored (logout is idempotent).
    try {
      const payload: any = this.jwtService.verify(refreshToken, { secret: getRefreshSecret() });
      if (payload?.tokenType !== 'refresh' || !payload.sub) return;

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true },
      });
      if (!user) return;

      const expiresAt =
        typeof payload.exp === 'number' ? new Date(payload.exp * 1000) : refreshTokenExpiry();
      await this.prisma.refreshToken.createMany({
        data: [
          {
            tokenHash,
            userId: payload.sub,
            expiresAt,
            revokedAt: new Date(),
          },
        ],
        skipDuplicates: true,
      });
    } catch {
      // Invalid/expired token or infrastructure error: logout stays idempotent.
    }
  }

  async cleanupExpiredRefreshTokens(): Promise<number> {
    const now = new Date();
    // Keep non-expired revoked rows so refresh-token reuse can still be detected.
    // Only expired rows are removed; active sessions are never touched.
    const result = await this.prisma.refreshToken.deleteMany({
      where: { expiresAt: { lt: now } },
    });
    return result.count;
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { store: true },
    });

    if (!user) {
      throw new NotFoundException('Foydalanuvchi topilmadi');
    }

    return {
      user: {
        id: user.id,
        phoneNumber: user.phoneNumber,
        fullName: user.fullName,
        telegramId: user.telegramId,
        role: user.role || 'USER',
      },
      store: user.store ? {
        id: user.store.id,
        name: user.store.name,
        address: user.store.address,
      } : null,
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { store: true },
    });

    if (!user) {
      throw new NotFoundException('Foydalanuvchi topilmadi');
    }

    if (dto.phoneNumber) {
      const existingUser = await this.prisma.user.findUnique({
        where: { phoneNumber: dto.phoneNumber },
      });
      if (existingUser && existingUser.id !== userId) {
        throw new ConflictException('Bu telefon raqam orqali allaqachon roʻyxatdan oʻtilgan');
      }
    }

    let telegramIdToUpdate: string | null | undefined = undefined;
    if (dto.telegramId !== undefined) {
      telegramIdToUpdate = dto.telegramId ? dto.telegramId.trim() : null;
      if (telegramIdToUpdate === '') {
        telegramIdToUpdate = null;
      }
    }

    if (telegramIdToUpdate) {
      const existingTelegram = await this.prisma.user.findUnique({
        where: { telegramId: telegramIdToUpdate },
      });
      if (existingTelegram && existingTelegram.id !== userId) {
        throw new ConflictException('Ushbu Telegram hisobi allaqachon boshqa profilga bogʻlangan');
      }
    }

    let storeAddressToUpdate: string | null | undefined = undefined;
    if (dto.storeAddress !== undefined) {
      storeAddressToUpdate = dto.storeAddress ? dto.storeAddress.trim() : null;
      if (storeAddressToUpdate === '') {
        storeAddressToUpdate = null;
      }
    }

    let passwordHash: string | undefined;
    if (dto.password) {
      passwordHash = await bcrypt.hash(dto.password, 10);
    }

    const storeUpdateData: any = {};
    if (dto.storeName) {
      storeUpdateData.name = dto.storeName;
    }
    if (storeAddressToUpdate !== undefined) {
      storeUpdateData.address = storeAddressToUpdate;
    }

    const passwordChangedAt = passwordHash ? new Date() : undefined;
    const updatedUser = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: userId },
        data: {
          ...(dto.fullName && { fullName: dto.fullName }),
          ...(dto.phoneNumber && { phoneNumber: dto.phoneNumber }),
          ...(telegramIdToUpdate !== undefined && { telegramId: telegramIdToUpdate }),
          ...(passwordHash && { passwordHash, refreshTokensRevokedAt: passwordChangedAt }),
          ...(Object.keys(storeUpdateData).length > 0 && {
            store: {
              update: storeUpdateData,
            },
          }),
        },
        include: { store: true },
      });

      if (passwordChangedAt) {
        await tx.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: passwordChangedAt },
        });
      }

      return updated;
    });

    const token = this.jwtService.sign(
      {
        sub: updatedUser.id,
        storeId: updatedUser.store ? updatedUser.store.id : null,
        phoneNumber: updatedUser.phoneNumber,
        role: updatedUser.role || 'USER',
      },
      { expiresIn: '1h' },
    );

    return {
      token,
      user: {
        id: updatedUser.id,
        phoneNumber: updatedUser.phoneNumber,
        fullName: updatedUser.fullName,
        telegramId: updatedUser.telegramId,
        role: updatedUser.role || 'USER',
      },
      store: updatedUser.store
        ? {
            id: updatedUser.store.id,
            name: updatedUser.store.name,
            address: updatedUser.store.address,
          }
        : null,
    };
  }

  // resetCode is stored as an HMAC hash, never as plain text.
  private hashResetCode(phoneNumber: string, code: string): string {
    const secret = (
      process.env.OTP_SECRET ||
      process.env.JWT_SECRET ||
      'temirdaftar-reset-secret'
    ).trim();
    return createHmac('sha256', secret).update(`${phoneNumber}:PASSWORD_RESET:${code}`).digest('hex');
  }

  async forgotPassword(phoneNumber: string) {
    const user = await this.prisma.user.findUnique({
      where: { phoneNumber },
    });

    if (!user) {
      throw new NotFoundException('Ushbu telefon raqamli foydalanuvchi topilmadi');
    }

    if (!user.telegramId) {
      throw new ConflictException(
        'Sizning profilingiz Telegram botga ulanmagan. Iltimos, parolni tiklash uchun administratorga murojaat qiling.'
      );
    }

    // Generate random 6-digit code
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes validity

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        resetCode: this.hashResetCode(phoneNumber, code),
        resetCodeExpiresAt: expiresAt,
      },
    });

    // Send the code via Telegram Bot
    const text = `🔒 *Temir Daftar* tizimidagi parolingizni tiklash uchun tasdiqlash kodi:\n\n` +
                 `🔑 *${code}*\n\n` +
                 `Ushbu kod 15 daqiqa davomida faol boʻladi. Agar siz parolni tiklashni soʻramagan boʻlsangiz, ushbu xabarga eʻtibor bermang.`;

    const sent = await this.telegramService.sendMessage(user.telegramId, text);
    if (!sent) {
      throw new ConflictException('Tasdiqlash kodini Telegram bot orqali yuborib boʻlmadi. Keyinroq qayta urinib koʻring.');
    }

    return { message: 'Tasdiqlash kodi Telegram botingizga yuborildi' };
  }

  async resetPassword(phoneNumber: string, code: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({
      where: { phoneNumber },
    });

    if (!user) {
      throw new NotFoundException('Foydalanuvchi topilmadi');
    }

    if (!user.resetCode || user.resetCode !== this.hashResetCode(phoneNumber, code)) {
      throw new ConflictException('Tasdiqlash kodi notoʻgʻri');
    }

    if (user.resetCodeExpiresAt && user.resetCodeExpiresAt < new Date()) {
      throw new ConflictException('Tasdiqlash kodining muddati tugagan. Iltimos, yangidan soʻrang.');
    }

    await this.applyNewPassword(user.id, newPassword);
    return { message: 'Parolingiz muvaffaqiyatli yangilandi. Yangi parol bilan tizimga kirishingiz mumkin.' };
  }

  /**
   * Internal password update used ONLY after the OTP module has verified the code.
   * It is not exposed by any public controller route.
   */
  async setPasswordAfterOtp(phoneNumber: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({
      where: { phoneNumber },
    });

    if (!user) {
      throw new NotFoundException('Foydalanuvchi topilmadi');
    }

    await this.applyNewPassword(user.id, newPassword);
    return { message: 'Parolingiz muvaffaqiyatli yangilandi. Yangi parol bilan tizimga kirishingiz mumkin.' };
  }

  private async applyNewPassword(userId: string, newPassword: string) {
    if (!newPassword || newPassword.length < 6) {
      throw new ConflictException('Parol kamida 6 ta belgidan iborat boʻlishi kerak');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          resetCode: null,
          resetCodeExpiresAt: null,
          refreshTokensRevokedAt: now,
        },
      });

      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }
}

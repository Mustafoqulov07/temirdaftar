import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: (() => {
        const secret = (process.env['JWT_SECRET'] || '').trim();
        if (!secret) {
          if (process.env.NODE_ENV === 'production') {
            throw new Error('JWT_SECRET environment variable is required in production');
          }
          console.warn('JWT_SECRET not set; using insecure development fallback.');
          return 'qarzdor-secret-key-123';
        }
        return secret;
      })(),
    });
  }

  async validate(payload: any) {
    if (!payload.sub || (!payload.storeId && payload.role !== 'SUPER_ADMIN')) {
      throw new UnauthorizedException('Yaroqsiz token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, isBlocked: true },
    });

    if (!user) {
      throw new UnauthorizedException('Foydalanuvchi topilmadi');
    }

    if (user.isBlocked) {
      throw new UnauthorizedException('Foydalanuvchi bloklangan');
    }

    // Role token'dan o'zgartirilgan bo'lsa, bazadagi rolni ustun qo'yamiz
    const role = user.role || payload.role || 'USER';

    if (role !== 'SUPER_ADMIN' && !payload.storeId) {
      throw new UnauthorizedException('Yaroqsiz token');
    }

    return {
      userId: payload.sub,
      storeId: payload.storeId || '',
      phoneNumber: payload.phoneNumber,
      role,
    };
  }
}

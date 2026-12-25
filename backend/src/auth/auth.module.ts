import { Module, forwardRef } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';

import { TelegramModule } from '../telegram/telegram.module';

@Module({
  imports: [
    PassportModule,
    forwardRef(() => TelegramModule),
    JwtModule.registerAsync({
      // Read the secret when the module is created, not when this file is imported.
      // Tests and deployment tools set JWT_SECRET before the Nest app starts.
      useFactory: () => {
        const secret = (process.env['JWT_SECRET'] || '').trim();
        if (!secret) {
          if (process.env.NODE_ENV === 'production') {
            throw new Error('JWT_SECRET environment variable is required in production');
          }
          console.warn('JWT_SECRET not set; using insecure development fallback. Do not use in production.');
          return {
            secret: 'qarzdor-secret-key-123',
            signOptions: { expiresIn: '1h' },
          };
        }
        return {
          secret,
          signOptions: { expiresIn: '1h' },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService],
})
export class AuthModule {}

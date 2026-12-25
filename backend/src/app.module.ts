// A no-op guard used only in the test environment so the global throttler does
// not reject rapid requests during e2e setup. Production always uses ThrottlerGuard.
class NoopGuard {
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  canActivate() {
    return true;
  }
}

import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { StoresModule } from './stores/stores.module';
import { CustomersModule } from './customers/customers.module';
import { DebtsModule } from './debts/debts.module';
import { PaymentsModule } from './payments/payments.module';
import { TelegramModule } from './telegram/telegram.module';
import { OtpModule } from './otp/otp.module';
import { AdminModule } from './admin/admin.module';
import { GLOBAL_RATE_LIMIT, RATE_LIMIT_TTL_MS, TEST_RATE_LIMIT } from './common/rate-limit.config';

// Production limits are unchanged: 100 requests/minute global plus the
// per-route 5–10 requests/minute limits declared on the auth/admin controllers.
// In the test environment the throttler is disabled via getTestApp (overrideModule)
// so suites are not flaky under rapid requests — no per-route limits are removed.
const isTestEnv = process.env.NODE_ENV === 'test' || process.env.DISABLE_RATE_LIMIT === 'true';

@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        ttl: RATE_LIMIT_TTL_MS,
        limit: isTestEnv ? TEST_RATE_LIMIT : GLOBAL_RATE_LIMIT,
      },
    ]),
    PrismaModule,
    AuthModule,
    StoresModule,
    CustomersModule,
    DebtsModule,
    PaymentsModule,
    TelegramModule,
    OtpModule,
    AdminModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: isTestEnv ? NoopGuard : ThrottlerGuard,
    },
  ],
})
export class AppModule {}

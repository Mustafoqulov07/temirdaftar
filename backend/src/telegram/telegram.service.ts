import { Injectable, OnModuleInit, OnModuleDestroy, Optional, Inject, forwardRef } from '@nestjs/common';
import { Telegraf, Markup } from 'telegraf';
import { PrismaService } from '../prisma/prisma.service';
import { OtpService } from '../otp/otp.service';
import * as bcrypt from 'bcrypt';

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private bot: Telegraf;
  private userStates = new Map<string, string>();
  private botUsername: string | null = null;

  constructor(
    private prisma: PrismaService,
    @Optional() @Inject(forwardRef(() => OtpService)) private otpService?: OtpService,
  ) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) {
      console.warn('⚠️ TELEGRAM_BOT_TOKEN .env faylida koʻrsatilmagan. Telegram bot ishga tushmaydi.');
      return;
    }
    this.bot = new Telegraf(token.trim());
    this.setupBot();
  }

  /**
   * Haqiqiy bot username'ini qaytaradi (getMe orqali, kesh bilan).
   * OTP havolalari shu username asosida quriladi — qattiq kodlangan
   * noto'g'ri botga yo'naltirish muammosi shu bilan hal qilinadi.
   */
  async getBotUsername(): Promise<string | null> {
    if (this.botUsername) return this.botUsername;
    if (!this.bot) return null;
    try {
      const me = await this.bot.telegram.getMe();
      this.botUsername = me.username || null;
      return this.botUsername;
    } catch (err) {
      console.error('getMe orqali bot username olishda xatolik:', err);
      return null;
    }
  }

  async onModuleInit() {
    if (!this.bot) return;

    // Bot username'ini oldindan olib qo'yamiz (OTP havolalari uchun)
    this.getBotUsername();

    // Buyruqlarni ro'yxatdan o'tkazamiz (xatolik bo'lsa ham davom etamiz)
    this.bot.telegram.setMyCommands([
      { command: 'start', description: 'Tizimni ishga tushirish va menyuni koʻrish' },
      { command: 'resetpassword', description: 'Parolni yangilash. (Foydalanish: /resetpassword yangi_parol)' },
    ]).catch((err) => {
      console.error('Telegram buyruqlarini roʻyxatdan oʻtkazishda xatolik:', err);
    });

    const adminId = process.env.ADMIN_TELEGRAM_ID;
    if (adminId && !Number.isNaN(Number(adminId))) {
      this.bot.telegram.setMyCommands([
        { command: 'start', description: 'Tizimni ishga tushirish va menyuni koʻrish' },
        { command: 'resetpassword', description: 'Parolni yangilash. (Foydalanish: /resetpassword)' },
        { command: 'magazine', description: 'Tizim statistikasi (Admin)' },
      ], {
        scope: { type: 'chat', chat_id: Number(adminId) }
      }).catch((err) => {
        console.error('Admin buyruqlarini roʻyxatdan oʻtkazishda xatolik:', err);
      });
    }

    // Webhook yoki polling rejimini tanlaymiz.
    // Production (Render) uchun webhook tavsiya etiladi — service uxlab qolsa ham
    // Telegram xabari kelganda uyg'onadi. WEBHOOK_URL yoki RENDER_EXTERNAL_URL
    // sozlangan bo'lsa webhook rejimi ishlaydi.
    const configuredWebhookUrl = (process.env.TELEGRAM_WEBHOOK_URL || '').trim();
    const renderExternalUrl = (process.env.RENDER_EXTERNAL_URL || '').trim();
    const appUrl = (process.env.APP_URL || '').trim();
    let baseUrl = configuredWebhookUrl;
    if (!baseUrl && (renderExternalUrl || appUrl)) {
      baseUrl = (renderExternalUrl || appUrl).replace(/\/$/, '') + '/api/telegram/webhook';
    }

    const secretToken = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();

    try {
      if (baseUrl) {
        // Webhook rejimi: avval eski pollingni to'xtatamiz
        await this.bot.telegram.deleteWebhook({ drop_pending_updates: false }).catch(() => {});
        await this.bot.telegram.setWebhook(baseUrl, secretToken ? { secret_token: secretToken } : undefined);
        console.log('🤖 Telegram bot webhook rejimida ishga tushdi.');
      } else {
        // Polling rejimi (dev): avval eski webhookni o'chiramiz (stale webhook pollingni bloklashi mumkin)
        await this.bot.telegram.deleteWebhook({ drop_pending_updates: false }).catch(() => {});
        this.bot.launch().catch((err) => {
          console.error('Telegram botni ishga tushirishda xatolik:', err);
        });
        console.log('🤖 Telegram bot muvaffaqiyatli ishga tushdi (Polling).');
      }
    } catch (err) {
      console.error('Telegram botni ishga tushirishda xatolik:', err);
    }
  }

  async handleUpdate(update: any): Promise<void> {
    if (!this.bot) return;
    try {
      await this.bot.handleUpdate(update);
    } catch (err) {
      console.error('Telegram updateni qayta ishlashda xatolik:', err);
    }
  }

  async onModuleDestroy() {
    if (this.bot) {
      try {
        await this.bot.telegram.deleteWebhook({ drop_pending_updates: false });
      } catch {
        // ignore
      }
      this.bot.stop('SIGINT');
    }
  }

  private setupBot() {
    // /start komandasi
    this.bot.command('start', async (ctx) => {
      const telegramId = ctx.from?.id?.toString();
      if (!telegramId) return;

      try {
        const user = await this.prisma.user.findUnique({
          where: { telegramId },
          include: { store: true },
        });

      if (user && user.role === 'SUPER_ADMIN') {
        await ctx.reply(
          `Assalomu alaykum, ${user.fullName}! 👑\n\nSiz tizim super adminisiz.\n\n/magazine buyrug‘i orqali tizim statistikasini ko‘rishingiz mumkin.`,
          {
            parse_mode: 'Markdown',
            reply_markup: {
              keyboard: [[{ text: '/magazine' }]],
              resize_keyboard: true,
            },
          },
        );
      } else if (user && user.store) {
        await ctx.reply(
          `Qayta ko'rishdan xursandmiz, ${user.fullName}!\n\nSizning do'koningiz: *${user.store.name}*\n\nQuyidagi tugmalar orqali tizimdan foydalanishingiz mumkin:`,
          {
            parse_mode: 'Markdown',
            ...this.getMainMenuKeyboard(),
          }
        );
      } else {
        await ctx.reply(
          `Assalomu alaykum! "Temir Daftar" — Raqamli Qarz Daftari ilovasining rasmiy botiga xush kelibsiz.\n\nTizimdan foydalanish uchun, iltimos, telefon raqamingizni yuborib roʻyxatdan oʻting yoki hisobingizni bogʻlang:`,
          Markup.keyboard([
            [Markup.button.contactRequest('📱 Telefon raqamni yuborish')],
          ]).resize()
        );
      }
      } catch (error) {
        console.error('/start qayta ishlashda xatolik:', error);
        await ctx.reply('Xatolik yuz berdi. Iltimos, keyinroq qayta urunib koʻring.');
      }
    });

    // /resetpassword komandasi (Parolni tiklash/o'zgartirish boshlash)
    this.bot.command('resetpassword', async (ctx) => {
      const telegramId = ctx.from.id.toString();
      
      try {
        const user = await this.prisma.user.findUnique({
          where: { telegramId },
        });

        if (!user) {
          return ctx.reply('Avval ro‘yxatdan o‘ting. Buning uchun /start buyrug‘ini bering.');
        }

        this.userStates.set(telegramId, 'WAITING_FOR_NEW_PASSWORD');
        await ctx.reply('🔐 Iltimos, yangi parolingizni kiriting (kamida 6 ta belgidan iborat boʻlsin):');
      } catch (error) {
        console.error('Parol oʻzgartirishni boshlashda xatolik:', error);
        await ctx.reply('Xatolik yuz berdi. Iltimos, keyinroq qayta urunib koʻring.');
      }
    });

    // /magazine komandasi (Faqat super admin uchun maxfiy statistika)
    this.bot.command('magazine', async (ctx) => {
      const telegramId = ctx.from.id.toString();
      const adminId = process.env.ADMIN_TELEGRAM_ID;

      // ADMIN_TELEGRAM_ID sozlangan bo'lsa va mos kelmasa, bazadan SUPER_ADMIN rolini tekshiramiz
      if (adminId && telegramId !== adminId) {
        const dbAdmin = await this.prisma.user.findFirst({
          where: { telegramId, role: 'SUPER_ADMIN' },
        });
        if (!dbAdmin) {
          return;
        }
      } else if (!adminId) {
        // ADMIN_TELEGRAM_ID ham, bazada SUPER_ADMIN ham bo'lmasa — javob bermaymiz
        const dbAdmin = await this.prisma.user.findFirst({
          where: { telegramId, role: 'SUPER_ADMIN' },
        });
        if (!dbAdmin) {
          return;
        }
      }

      try {
        const [
          usersCount,
          telegramUsersCount,
          storesCount,
          customersCount,
          debtsCount,
          paymentsCount,
          paymentsSum,
        ] = await Promise.all([
          this.prisma.user.count(),
          this.prisma.user.count({ where: { telegramId: { not: null } } }),
          this.prisma.store.count(),
          this.prisma.customer.count({ where: { deletedAt: null } }),
          this.prisma.debt.count({ where: { deletedAt: null } }),
          this.prisma.payment.count({ where: { deletedAt: null } }),
          this.prisma.payment.aggregate({
            where: { deletedAt: null },
            _sum: { amount: true },
          }),
        ]);

        const debtItems = await this.prisma.debtItem.findMany({
          where: { debt: { deletedAt: null } },
        });
        const totalDebtsSum = debtItems.reduce(
          (sum, item) => sum + Number(item.quantity) * Number(item.pricePerUnit),
          0,
        );

        const formattedDebt = new Intl.NumberFormat('uz-UZ').format(totalDebtsSum);
        const formattedPayment = new Intl.NumberFormat('uz-UZ').format(Number(paymentsSum._sum.amount || 0));

        let responseText = `📊 *Tizim statistikasi (Admin):*\n\n` +
          `👥 *Jami foydalanuvchilar:* ${usersCount} ta\n` +
          `🤖 *Telegram ulovchilar:* ${telegramUsersCount} ta\n` +
          `🏪 *Jami do'konlar:* ${storesCount} ta\n` +
          `👥 *Jami mijozlar:* ${customersCount} ta\n\n` +
          `💰 *Jami qarzlar:* ${formattedDebt} so'm (${debtsCount} ta tranzaksiya)\n` +
          `💵 *Jami to'lovlar:* ${formattedPayment} so'm (${paymentsCount} ta tranzaksiya)\n\n` +
          `Your Telegram ID: \`${telegramId}\``;

        if (!adminId) {
          responseText += `\n\n⚠️ *Eslatma:* Ushbu ma'lumotlarni faqat o'zingiz ko'rishingiz uchun Render panelida \`ADMIN_TELEGRAM_ID\` muhit o'zgaruvchisiga \`${telegramId}\` qiymatini o'rnating.`;
        }

        await ctx.reply(responseText, { parse_mode: 'Markdown' });
      } catch (error) {
        console.error('Admin statistikasini olishda xatolik:', error);
        await ctx.reply('Xatolik yuz berdi. Iltimos, keyinroq qayta urunib koʻring.');
      }
    });

    // Kontak yuborilganda
    this.bot.on('contact', async (ctx) => {
      try {
        const contact = ctx.message.contact;
        const telegramId = ctx.from.id.toString();

        // Kontakt foydalanuvchining o'ziga tegishli ekanligini tekshiramiz
        if (contact.user_id !== ctx.from.id) {
          return ctx.reply('⚠️ Iltimos, faqat oʻzingizning telefon raqamingizni yuboring.');
        }

        // Telefon raqamni formatlash (masalan, +998901234567)
        let phoneNumber = contact.phone_number;
        if (!phoneNumber.startsWith('+')) {
          phoneNumber = '+' + phoneNumber;
        }

        // Telefoni bo'yicha bazada qidirish
        const existingUser = await this.prisma.user.findUnique({
          where: { phoneNumber },
          include: { store: true },
        });

        if (existingUser) {
          // Foydalanuvchi bor, lekin telegramId hali ulanmagan
          await this.prisma.user.update({
            where: { id: existingUser.id },
            data: { telegramId },
          });

          await ctx.reply(
            `Tabriklaymiz! Sizning Telegram hisobingiz "${existingUser.fullName}" profiliga muvaffaqiyatli bog'landi. 🎉`,
            this.getMainMenuKeyboard()
          );

          // Agar saytda OTP kutilayotgan bo'lsa — darhol yuboramiz
          // (faqat shu telefon raqamga tegishli pending OTP'larni)
          if (this.otpService) {
            await this.otpService.deliverPendingOtpForTelegram(telegramId, phoneNumber);
          }
        } else if (
          this.otpService &&
          this.otpService.hasPendingOtpForPhone(phoneNumber, 'REGISTER')
        ) {
          // Sayt/ilovada REGISTER OTP kutilmoqda — bu yerda hisob YARATMAYMIZ.
          // Aks holda foydalanuvchi ilovada kodni kiritgach
          // "Bu telefon raqam allaqachon ro'yxatdan o'tgan" (409) xatosini oladi,
          // lekin hisob (tasodifiy parol bilan) bazada qolib ketadi.
          await this.otpService.deliverPendingOtpForTelegram(telegramId, phoneNumber);
          await ctx.reply(
            '📱 Tasdiqlash kodi shu chatga yuborildi.\n\n' +
              'Iltimos, ro‘yxatdan o‘tishni sayt yoki ilovadagi formada yakunlang — ' +
              'hisob siz kiritgan parol va do‘kon nomi bilan yaratiladi.',
          );
          return;
        } else {
          // Yangi foydalanuvchi yaratamiz (faqat sayt/ilovada OTP kutilmayotganda)
          const fullName = [contact.first_name, contact.last_name]
            .filter(Boolean)
            .join(' ') || 'Foydalanuvchi';
          
          const passwordHash = await bcrypt.hash(Math.random().toString(36).substring(2), 10);

          await this.prisma.$transaction(async (tx) => {
            const newUser = await tx.user.create({
              data: {
                phoneNumber,
                fullName,
                passwordHash,
                telegramId,
              },
            });

            await tx.store.create({
              data: {
                name: `${fullName} do'koni`,
                userId: newUser.id,
              },
            });
          });

          await ctx.reply(
            `Ro'yxatdan muvaffaqiyatli o'tdingiz va siz uchun yangi do'kon yaratildi! 🚀\n\nEndi quyidagi tugma orqali qarz daftaringizni ochishingiz mumkin.`,
            this.getMainMenuKeyboard()
          );

          // Saytda REGISTER OTP kutilayotgan bo'lishi mumkin — yetkazib beramiz
          if (this.otpService) {
            await this.otpService.deliverPendingOtpForTelegram(telegramId, phoneNumber);
          }
        }
      } catch (error) {
        console.error('Kontaktni qayta ishlashda xatolik:', error);
        await ctx.reply('Xatolik yuz berdi. Iltimos, keyinroq qayta urunib koʻring.');
      }
    });

    // Statistika tugmasi bosilganda
    this.bot.hears('📊 Statistika', async (ctx) => {
      const telegramId = ctx.from.id.toString();
      const user = await this.prisma.user.findUnique({
        where: { telegramId },
        include: { store: true },
      });

      if (user && user.role === 'SUPER_ADMIN') {
        return ctx.reply(
          '👑 Siz tizim super adminisiz. Umumiy statistikani ko‘rish uchun /magazine buyrug‘ini yuboring.',
        );
      }

      if (!user || !user.store) {
        return ctx.reply('Avval ro‘yxatdan o‘ting. Buning uchun /start buyrug‘ini bering.');
      }

      // Mijozlar va ularning umumiy qarzini hisoblaymiz
      const customersCount = await this.prisma.customer.count({
        where: { storeId: user.store.id, deletedAt: null },
      });

      const customers = await this.prisma.customer.findMany({
        where: { storeId: user.store.id, deletedAt: null },
        include: {
          debts: {
            where: { deletedAt: null },
            include: { items: true },
          },
          payments: {
            where: { deletedAt: null },
          },
        },
      });

      const totalDebt = customers.reduce((sum, c) => {
        const totalDebtAmount = c.debts.reduce((sum, d) => {
          return sum + d.items.reduce((itemSum, item) => itemSum + Number(item.quantity) * Number(item.pricePerUnit), 0);
        }, 0);
        const totalPaymentAmount = c.payments.reduce((sum, p) => sum + Number(p.amount), 0);
        return sum + (totalDebtAmount - totalPaymentAmount);
      }, 0);

      const formattedDebt = new Intl.NumberFormat('uz-UZ').format(totalDebt);

      await ctx.reply(
        `📊 *Sizning do'koningiz statistikasi:*\n\n` +
        `🏪 *Do'kon:* ${user.store.name}\n` +
        `👥 *Mijozlar soni:* ${customersCount} nafar\n` +
        `💰 *Umumiy qarz miqdori:* ${formattedDebt} so'm`,
        { parse_mode: 'Markdown' }
      );
    });

    // Profil tugmasi bosilganda
    this.bot.hears('👤 Profil', async (ctx) => {
      const telegramId = ctx.from.id.toString();
      const user = await this.prisma.user.findUnique({
        where: { telegramId },
      });

      if (user && user.role === 'SUPER_ADMIN') {
        return ctx.reply(
          `👑 *Super Admin profilingiz:*\n\n` +
          `📝 *Ism:* ${user.fullName}\n` +
          `📞 *Telefon:* ${user.phoneNumber}\n` +
          `🆔 *Telegram ID:* \`${user.telegramId}\``,
          { parse_mode: 'Markdown' },
        );
      }

      const withStore = await this.prisma.user.findUnique({
        where: { telegramId },
        include: { store: true },
      });

      if (!withStore || !withStore.store) {
        return ctx.reply('Avval ro‘yxatdan o‘ting. Buning uchun /start buyrug‘ini bering.');
      }

      await ctx.reply(
        `👤 *Sizning profilingiz:*\n\n` +
        `📝 *Ism:* ${withStore.fullName}\n` +
        `📞 *Telefon:* ${withStore.phoneNumber}\n` +
        `🏪 *Do'kon:* ${withStore.store.name}\n` +
        `🆔 *Telegram ID:* \`${withStore.telegramId}\``,
        { parse_mode: 'Markdown' }
      );
    });

    // Har qanday boshqa matnli xabarlar uchun
    this.bot.on('text', async (ctx) => {
      const telegramId = ctx.from.id.toString();
      const text = ctx.message.text ? ctx.message.text.trim() : '';

      // Agar parol kiritish holatida bo'lsa
      if (this.userStates.get(telegramId) === 'WAITING_FOR_NEW_PASSWORD') {
        if (text.length < 6) {
          return ctx.reply('⚠️ Parol uzunligi kamida 6 ta belgidan iborat boʻlishi kerak. Iltimos, qaytadan yozing:');
        }

        try {
          const user = await this.prisma.user.findUnique({
            where: { telegramId },
          });

          if (!user) {
            this.userStates.delete(telegramId);
            return ctx.reply('Foydalanuvchi topilmadi.');
          }

          const passwordHash = await bcrypt.hash(text, 10);
          const now = new Date();
          await this.prisma.$transaction(async (tx) => {
            await tx.user.update({
              where: { id: user.id },
              data: { passwordHash, refreshTokensRevokedAt: now },
            });
            await tx.refreshToken.updateMany({
              where: { userId: user.id, revokedAt: null },
              data: { revokedAt: now },
            });
          });

          this.userStates.delete(telegramId);
          await ctx.reply(
            '✅ Bajarildi! Yangi parolingiz muvaffaqiyatli saqlandi. Endi brauzer orqali kirganingizda shu yangi parolni ishlatishingiz mumkin.',
            this.getMainMenuKeyboard()
          );
        } catch (error) {
          console.error('Parolni yangilashda xatolik:', error);
          await ctx.reply('Xatolik yuz berdi. Iltimos, qaytadan urinib koʻring.');
        }
        return;
      }

      const user = await this.prisma.user.findUnique({
        where: { telegramId },
      });

      if (user) {
        await ctx.reply(
          'Quyidagi menyu tugmalaridan foydalaning yoki Mini Appni oching:',
          this.getMainMenuKeyboard()
        );
      } else {
        await ctx.reply(
          'Iltimos, avval telefon raqamingizni yuborib roʻyxatdan oʻting.',
          Markup.keyboard([
            [Markup.button.contactRequest('📱 Telefon raqamni yuborish')],
          ]).resize()
        );
      }
    });
  }

  async sendMessage(telegramId: string, text: string, parseMode?: 'Markdown' | 'HTML'): Promise<boolean> {
    if (!this.bot) {
      console.warn('Telegram bot is not initialized. Cannot send message.');
      return false;
    }
    try {
      await this.bot.telegram.sendMessage(telegramId, text, parseMode ? { parse_mode: parseMode } : undefined);
      return true;
    } catch (error) {
      console.error(`Error sending telegram message to ${telegramId}:`, error);
      // Markdown parse xatosi bo'lsa — formatlashsiz qayta urinamiz (kod yetib borishi muhim)
      if (parseMode) {
        try {
          const plain = text.replace(/[*_`\[\]]/g, '');
          await this.bot.telegram.sendMessage(telegramId, plain);
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }
  }

  private getMainMenuKeyboard() {
    const webAppUrl = process.env.TELEGRAM_MINI_APP_URL || 'https://temirdaftar.pages.dev';
    
    return Markup.keyboard([
      [Markup.button.webApp('🌐 Mini Appni ochish', webAppUrl)],
      ['📊 Statistika', '👤 Profil'],
    ]).resize();
  }
}

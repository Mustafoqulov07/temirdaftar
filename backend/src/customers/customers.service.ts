import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { netDebtOf, debtTotalOf, round2, withSerializableRetry } from '../common/debt-math';

@Injectable()
export class CustomersService {
  constructor(private prisma: PrismaService) {}

  async create(storeId: string, dto: CreateCustomerDto) {
    // Serializable tranzaksiya: parallel so'rovlar bir xil serialId olmasligi uchun
    // (max+1 usuli race condition'ga moyil — shuning uchun qat'iy izolyatsiya + retry)
    return withSerializableRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          if (dto.phoneNumber) {
            // Do'kon egasining telefon raqami mijoz sifatida qo'shilishini bloklaymiz
            const store = await tx.store.findUnique({
              where: { id: storeId },
              include: { user: true },
            });
            if (store?.user?.phoneNumber && store.user.phoneNumber === dto.phoneNumber) {
              throw new BadRequestException('Doʻkon egasining telefon raqamini mijoz sifatida qoʻshib boʻlmaydi');
            }

            const existing = await tx.customer.findFirst({
              where: {
                storeId,
                phoneNumber: dto.phoneNumber,
                deletedAt: null,
              },
            });
            if (existing) {
              throw new ConflictException('Ushbu telefon raqamli mijoz doʻkonda allaqachon mavjud');
            }
          }

          const maxCustomer = await tx.customer.findFirst({
            where: { storeId },
            orderBy: { serialId: 'desc' },
            select: { serialId: true },
          });
          const nextSerialId = (maxCustomer?.serialId || 0) + 1;

          return tx.customer.create({
            data: {
              fullName: dto.fullName,
              phoneNumber: dto.phoneNumber || null,
              storeId,
              serialId: nextSerialId,
            },
          });
        },
        { isolationLevel: 'Serializable' },
      ),
    );
  }

  async findAll(storeId: string, search?: string) {
    const customers = await this.prisma.customer.findMany({
      where: {
        storeId,
        deletedAt: null,
      },
      include: {
        debts: {
          where: { deletedAt: null },
          include: {
            items: true,
          },
        },
        payments: {
          where: { deletedAt: null },
        },
      },
      orderBy: {
        fullName: 'asc',
      },
    });

    const mapped = customers.map((c) => ({
      id: c.id,
      serialId: c.serialId,
      fullName: c.fullName,
      phoneNumber: c.phoneNumber,
      lastActivityAt: c.lastActivityAt,
      createdAt: c.createdAt,
      // Manfiy qiymat = ortiqcha to'lov (oldindan to'langan pul) — frontendda ko'rsatiladi
      totalDebt: netDebtOf(c.debts, c.payments),
    }));

    if (search) {
      const s = search.toLowerCase().trim();
      return mapped.filter((c) => {
        const idMatches = c.serialId ? c.serialId.toString().includes(s) : false;
        const nameMatches = c.fullName.toLowerCase().includes(s);
        const phoneMatches = c.phoneNumber ? c.phoneNumber.toLowerCase().includes(s) : false;
        return idMatches || nameMatches || phoneMatches;
      });
    }

    return mapped;
  }

  async findOne(storeId: string, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, storeId, deletedAt: null },
    });

    if (!customer) {
      throw new NotFoundException('Mijoz topilmadi');
    }

    // Qarzlar tarixi (soft-deleted bo'lmaganlar)
    const debts = await this.prisma.debt.findMany({
      where: { customerId: id, deletedAt: null },
      include: {
        items: {
          include: {
            product: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // To'lovlar tarixi (soft-deleted bo'lmaganlar)
    const payments = await this.prisma.payment.findMany({
      where: { customerId: id, deletedAt: null },
      orderBy: { paymentDate: 'desc' },
    });

    // Jami qarz va to'lov hisobi (umumiy helper orqali)
    const totalDebtAmount = debts.reduce((sum, d) => sum + debtTotalOf(d.items), 0);
    const totalPaymentAmount = payments.reduce((sum, p) => sum + Number(p.amount), 0);

    // Umumiy operatsiyalar logini shakllantiramiz
    const history = [
      ...debts.map((d) => {
        const dAmount = debtTotalOf(d.items);
        return {
          id: d.id,
          type: 'DEBT',
          amount: dAmount,
          date: d.createdAt,
          comment: d.comment,
          isPaid: d.isPaid,
          dueDate: d.dueDate,
          items: d.items.map((i) => ({
            productName: i.product.name,
            quantity: Number(i.quantity),
            pricePerUnit: Number(i.pricePerUnit),
            totalPrice: Number(i.quantity) * Number(i.pricePerUnit),
          })),
        };
      }),
      ...payments.map((p) => ({
        id: p.id,
        type: 'PAYMENT',
        amount: Number(p.amount),
        date: p.paymentDate,
        comment: p.comment,
      })),
    ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return {
      customer: {
        id: customer.id,
        serialId: customer.serialId,
        fullName: customer.fullName,
        phoneNumber: customer.phoneNumber,
        totalDebt: round2(totalDebtAmount - totalPaymentAmount),
        lastActivityAt: customer.lastActivityAt,
        createdAt: customer.createdAt,
      },
      history,
    };
  }

  async update(storeId: string, id: string, dto: UpdateCustomerDto) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, storeId, deletedAt: null },
    });

    if (!customer) {
      throw new NotFoundException('Mijoz topilmadi');
    }

    if (dto.phoneNumber) {
      // Do'kon egasining telefon raqami mijoz sifatida yangilanishini bloklaymiz
      const store = await this.prisma.store.findUnique({
        where: { id: storeId },
        include: { user: true },
      });
      if (store?.user?.phoneNumber && store.user.phoneNumber === dto.phoneNumber) {
        throw new BadRequestException('Doʻkon egasining telefon raqamini mijoz sifatida qoʻshib boʻlmaydi');
      }

      const existing = await this.prisma.customer.findFirst({
        where: {
          storeId,
          phoneNumber: dto.phoneNumber,
          id: { not: id },
          deletedAt: null,
        },
      });
      if (existing) {
        throw new ConflictException('Ushbu telefon raqamli mijoz doʻkonda allaqachon mavjud');
      }
    }

    return this.prisma.customer.update({
      where: { id },
      data: {
        fullName: dto.fullName !== undefined ? dto.fullName : undefined,
        phoneNumber: dto.phoneNumber !== undefined ? dto.phoneNumber : undefined,
      },
    });
  }

  async remove(storeId: string, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, storeId, deletedAt: null },
    });

    if (!customer) {
      throw new NotFoundException('Mijoz topilmadi');
    }

    const now = new Date();

    // Tranzaksiya orqali mijoz, uning qarzlari va to'lovlarini soft delete qilamiz
    // Bu dashboard statistikasiga o'chirilgan ma'lumotlar ta'sir qilmasligi uchun kerak
    await this.prisma.$transaction(async (tx) => {
      // 1. Mijozning barcha qarzlarini soft delete qilish
      await tx.debt.updateMany({
        where: { customerId: id, deletedAt: null },
        data: { deletedAt: now },
      });

      // 2. Mijozning barcha to'lovlarini soft delete qilish
      await tx.payment.updateMany({
        where: { customerId: id, deletedAt: null },
        data: { deletedAt: now },
      });

      // 3. Mijozning o'zini soft delete qilish
      await tx.customer.update({
        where: { id },
        data: {
          deletedAt: now,
          lastActivityAt: now,
        },
      });
    });

    return { success: true, message: 'Mijoz muvaffaqiyatli oʻchirildi' };
  }
}

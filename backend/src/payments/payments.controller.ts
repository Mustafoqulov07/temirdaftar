import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser, UserSession } from '../auth/decorators/get-user.decorator';

@Controller('payments')
@UseGuards(JwtAuthGuard)
export class PaymentsController {
  constructor(private paymentsService: PaymentsService) {}

  @Post()
  async create(@GetUser() session: UserSession, @Body() dto: CreatePaymentDto) {
    const payment = await this.paymentsService.create(session.storeId, dto);
    // Prisma Decimal aralashuvi songa o'girlaymiz
    return {
      ...payment,
      amount: Number(payment.amount),
    };
  }
}

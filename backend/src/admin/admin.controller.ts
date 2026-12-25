import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from './guards/super-admin.guard';
import { ResetStorePasswordDto } from './dto/reset-store-password.dto';
import { BroadcastDto } from './dto/broadcast.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard, SuperAdminGuard)
@Throttle({ default: { limit: 60, ttl: 60000 } })
export class AdminController {
  constructor(private adminService: AdminService) {}

  @Get('stats')
  getStats() {
    return this.adminService.getGlobalStats();
  }

  @Get('stores')
  getStores(@Query('search') search?: string) {
    return this.adminService.getAllStores(search);
  }

  @Get('stores/:id')
  getStoreDetails(@Param('id') id: string) {
    return this.adminService.getStoreDetails(id);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Patch('stores/:id/toggle-block')
  toggleStoreBlock(@Param('id') id: string) {
    return this.adminService.toggleStoreBlock(id);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('stores/:id/reset-password')
  resetStorePassword(
    @Param('id') id: string,
    @Body() dto: ResetStorePasswordDto,
  ) {
    return this.adminService.resetStorePassword(id, dto.newPassword);
  }

  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @Post('broadcast')
  broadcast(@Body() dto: BroadcastDto) {
    return this.adminService.broadcastMessage(dto.message);
  }
}

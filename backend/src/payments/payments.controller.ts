import { BadRequestException, Body, ConflictException, Controller, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthGuard, Roles } from '../auth/auth.guard';

@Controller('drivers')
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class PaymentsController {
  constructor(private readonly prisma: PrismaService) {}
  @Post(':id/payments')
  async create(@Param('id') id: string, @Body() body: { period: string; amount: number; note?: string }) {
    const driver = await this.prisma.user.findUnique({ where: { id } });
    if (!driver || driver.role !== 'CONDUCTOR') throw new NotFoundException('Conductor inexistente');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(body?.period ?? '') || !Number.isInteger(body?.amount) || body.amount <= 0 || body.period < driver.createdAt.toISOString().slice(0, 7) || body.period > new Date().toISOString().slice(0, 7)) throw new BadRequestException('Período o monto inválido');
    try { return await this.prisma.driverPayment.create({ data: { driverId: id, period: body.period, amount: body.amount, note: body.note } }); }
    catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Ya existe un pago para este mes');
      throw error;
    }
  }
}

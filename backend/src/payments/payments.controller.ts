import { BadRequestException, Body, ConflictException, Controller, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthGuard, Roles } from '../auth/auth.guard';

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const month = (d: Date) => d.toISOString().slice(0, 7);

@Controller('drivers')
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class PaymentsController {
  constructor(private readonly prisma: PrismaService) {}

  /** Registra la mensualidad que el conductor pagó. Un pago por mes. */
  @Post(':id/payments')
  async create(@Param('id', ParseUUIDPipe) id: string, @Body() body: { period?: string; amount?: number; note?: string }) {
    const driver = await this.prisma.user.findUnique({ where: { id } });
    if (!driver || driver.role !== 'CONDUCTOR' || driver.deletedAt) throw new NotFoundException('Ese conductor no existe');
    const period = body?.period ?? '';
    if (!PERIOD.test(period) || period < month(driver.createdAt) || period > month(new Date())) {
      throw new BadRequestException('Mes inválido: use AAAA-MM, desde que el conductor entró y no en el futuro');
    }
    if (!Number.isInteger(body?.amount) || (body.amount as number) <= 0) throw new BadRequestException('Monto inválido');
    try {
      return await this.prisma.driverPayment.create({
        data: { driverId: id, period, amount: body.amount as number, note: body.note?.trim() || null },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ese mes ya tiene un pago registrado');
      }
      throw e;
    }
  }
}

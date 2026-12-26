import { BadRequestException, Body, ConflictException, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { debt } from '../payments/debt';

type DriverInput = {
  phone?: string;
  name?: string;
  pin?: string;
  active?: boolean;
  plate?: string;
  carColor?: string;
  monthlyFee?: number | null;
  dueDay?: number | null;
};

/** Nunca sale el hash del PIN hacia la app. */
const publicUser = ({ pinHash, sessionVersion, deletedAt, ...user }: User) => user;

export const validPhone = (phone: string) => /^\d{10}$/.test(phone);
export const validPin = (pin: string) => /^\d{4,8}$/.test(pin);
const validFee = (fee: number | null | undefined) => fee == null || (Number.isInteger(fee) && fee >= 0);
const validDueDay = (day: number | null | undefined) => day == null || (Number.isInteger(day) && day >= 1 && day <= 28);

/** Desactivar la cuenta o cambiar el PIN deja sin efecto los tokens ya entregados. */
export const closesSessions = (body: { active?: boolean; pin?: string }) => body.active === false || !!body.pin;

/** Traduce el choque de un campo único a un mensaje para el usuario. */
export function taken(e: unknown) {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
    const field = (e.meta?.target as string[] | undefined)?.[0];
    return new ConflictException(field === 'plate' ? 'Esa placa ya está registrada' : 'Ese celular ya está registrado');
  }
  return e;
}

@Controller('drivers')
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Conductores con su estado de mora, que se calcula al vuelo. */
  @Get()
  async list() {
    const drivers = await this.prisma.user.findMany({
      where: { role: 'CONDUCTOR', deletedAt: null },
      include: { payments: { select: { period: true, amount: true } } },
      orderBy: { name: 'asc' },
    });
    return drivers.map(({ payments, ...driver }) => ({ ...publicUser(driver), debt: debt({ ...driver, payments }) }));
  }

  @Get('debts')
  async debts() {
    return (await this.list()).filter((d) => d.debt.overdue);
  }

  @Post()
  async create(@Body() body: DriverInput) {
    if (!body?.phone || !validPhone(body.phone)) throw new BadRequestException('El celular debe tener 10 dígitos');
    if (!body.name?.trim()) throw new BadRequestException('Falta el nombre');
    if (!body.pin || !validPin(body.pin)) throw new BadRequestException('El PIN debe tener entre 4 y 8 dígitos');
    if (!validFee(body.monthlyFee) || !validDueDay(body.dueDay)) throw new BadRequestException('Mensualidad o día de vencimiento inválidos');
    try {
      const driver = await this.prisma.user.create({
        data: {
          role: 'CONDUCTOR',
          phone: body.phone,
          name: body.name.trim(),
          pinHash: await bcrypt.hash(body.pin, 10),
          active: body.active ?? true,
          plate: body.plate?.trim() || null,
          carColor: body.carColor?.trim() || null,
          monthlyFee: body.monthlyFee ?? null,
          dueDay: body.dueDay ?? null,
        },
      });
      return publicUser(driver);
    } catch (e) {
      throw taken(e);
    }
  }

  @Patch(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: DriverInput) {
    const driver = await this.prisma.user.findUnique({ where: { id } });
    if (!driver || driver.role !== 'CONDUCTOR' || driver.deletedAt) throw new NotFoundException('Ese conductor no existe');
    if (body.phone !== undefined && !validPhone(body.phone)) throw new BadRequestException('El celular debe tener 10 dígitos');
    if (body.name !== undefined && !body.name.trim()) throw new BadRequestException('Falta el nombre');
    if (body.pin !== undefined && !validPin(body.pin)) throw new BadRequestException('El PIN debe tener entre 4 y 8 dígitos');
    if (!validFee(body.monthlyFee) || !validDueDay(body.dueDay)) throw new BadRequestException('Mensualidad o día de vencimiento inválidos');
    try {
      const updated = await this.prisma.user.update({
        where: { id },
        data: {
          phone: body.phone,
          name: body.name?.trim(),
          active: body.active,
          plate: body.plate?.trim() || undefined,
          carColor: body.carColor?.trim() || undefined,
          monthlyFee: body.monthlyFee,
          dueDay: body.dueDay,
          ...(body.pin ? { pinHash: await bcrypt.hash(body.pin, 10) } : {}),
          ...(closesSessions(body) ? { sessionVersion: { increment: 1 } } : {}),
        },
      });
      if (closesSessions(body)) this.realtime.closeSessions(id);
      return publicUser(updated);
    } catch (e) {
      throw taken(e);
    }
  }
}

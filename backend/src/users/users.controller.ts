import { BadRequestException, Body, ConflictException, Controller, Get, NotFoundException, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { hash } from 'bcrypt';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { publicUser } from '../auth/auth.service';
import { debt } from '../payments/debt';

type DriverInput = { phone?: string; name?: string; password?: string; active?: boolean; movilNumber?: string; plate?: string; monthlyFee?: number | null };
const validPhone = (phone: string) => /^\d{8,15}$/.test(phone);
const validFee = (fee: number | null | undefined) => fee == null || (Number.isInteger(fee) && fee >= 0);

@Controller('drivers')
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list() {
    const users = await this.prisma.user.findMany({ where: { role: 'CONDUCTOR' }, include: { payments: true }, orderBy: { name: 'asc' } });
    return users.map((user) => ({ ...publicUser(user), debt: debt(user) }));
  }

  @Get('debts')
  async debts() {
    const users = await this.list();
    return users.filter((user) => user.debt.overdue);
  }

  @Post()
  async create(@Body() body: DriverInput) {
    if (!body?.phone || !validPhone(body.phone) || !body.name?.trim() || !body.password || body.password.length < 8 || !validFee(body.monthlyFee)) throw new BadRequestException('Teléfono, nombre, clave de al menos 8 caracteres y mensualidad válida son requeridos');
    try {
      const user = await this.prisma.user.create({ data: { phone: body.phone, name: body.name.trim(), passwordHash: await hash(body.password, 12), role: 'CONDUCTOR', active: body.active, movilNumber: body.movilNumber, plate: body.plate, monthlyFee: body.monthlyFee } });
      return publicUser(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Teléfono ya registrado');
      throw error;
    }
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: DriverInput) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user || user.role !== 'CONDUCTOR') throw new NotFoundException('Conductor inexistente');
    if (body.phone !== undefined && !validPhone(body.phone) || body.name !== undefined && !body.name.trim() || body.password !== undefined && body.password.length < 8 || !validFee(body.monthlyFee)) throw new BadRequestException('Datos inválidos');
    try {
      const updated = await this.prisma.user.update({ where: { id }, data: {
        phone: body.phone, name: body.name?.trim(), active: body.active, movilNumber: body.movilNumber, plate: body.plate, monthlyFee: body.monthlyFee,
        ...(body.password ? { passwordHash: await hash(body.password, 12) } : {}),
      } });
      return publicUser(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Teléfono ya registrado');
      throw error;
    }
  }
}

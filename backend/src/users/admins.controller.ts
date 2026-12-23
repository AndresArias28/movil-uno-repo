import { BadRequestException, Body, Controller, Get, Logger, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { AuthUser } from '../auth/auth.service';
import { taken, validPhone, validPin } from './users.controller';

/** Lo único que sale hacia la app: nunca el hash del PIN. */
const adminFields = { id: true, name: true, phone: true } as const;

/**
 * Cuentas de administrador. Cualquier administrador puede crear otra.
 * shortcut: el celular no se edita, porque al reiniciar se volvería a crear la cuenta de ADMIN_PHONE;
 * tampoco se desactivan, porque el JWT ya entregado seguiría sirviendo hasta 30 días.
 */
@Controller('admins')
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class AdminsController {
  private readonly logger = new Logger(AdminsController.name);

  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list() {
    return this.prisma.user.findMany({ where: { role: 'ADMIN' }, select: adminFields, orderBy: { name: 'asc' } });
  }

  @Post()
  async create(@Body() body: { phone?: string; name?: string; pin?: string }, @Req() req: { user: AuthUser }) {
    if (!body?.phone || !validPhone(body.phone)) throw new BadRequestException('El celular debe tener 10 dígitos');
    if (!body.name?.trim()) throw new BadRequestException('Falta el nombre');
    if (!body.pin || !validPin(body.pin)) throw new BadRequestException('El PIN debe tener entre 4 y 8 dígitos');
    try {
      const admin = await this.prisma.user.create({
        data: { role: 'ADMIN', phone: body.phone, name: body.name.trim(), pinHash: await bcrypt.hash(body.pin, 10) },
        select: adminFields,
      });
      this.logger.log(`Administrador ${admin.id} creado por ${req.user.sub}`);
      return admin;
    } catch (e) {
      throw taken(e);
    }
  }

  /** Cambia el nombre o pone un PIN nuevo (no hay recuperación de PIN). */
  @Patch(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: { name?: string; pin?: string }, @Req() req: { user: AuthUser }) {
    const admin = await this.prisma.user.findUnique({ where: { id } });
    if (!admin || admin.role !== 'ADMIN') throw new NotFoundException('Ese administrador no existe');
    if (body?.name !== undefined && !body.name.trim()) throw new BadRequestException('Falta el nombre');
    if (body?.pin !== undefined && !validPin(body.pin)) throw new BadRequestException('El PIN debe tener entre 4 y 8 dígitos');
    const updated = await this.prisma.user.update({
      where: { id },
      data: { name: body?.name?.trim(), ...(body?.pin ? { pinHash: await bcrypt.hash(body.pin, 10) } : {}) },
      select: adminFields,
    });
    this.logger.log(`Administrador ${id} modificado por ${req.user.sub}${body?.pin ? ' (PIN nuevo)' : ''}`);
    return updated;
  }
}

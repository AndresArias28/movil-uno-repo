import { BadRequestException, Body, ConflictException, Controller, Get, Logger, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { AuthUser, SESSION_CLOSED } from '../auth/auth.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { closesSessions, taken, validPhone, validPin } from './users.controller';

/** Lo único que sale hacia la app: nunca el hash del PIN. */
const adminFields = { id: true, name: true, phone: true, active: true } as const;

/**
 * Cuentas de administrador. Cualquier administrador puede crear otra.
 * shortcut: el celular no se edita, porque al reiniciar se volvería a crear la cuenta de ADMIN_PHONE.
 */
@Controller('admins')
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class AdminsController {
  private readonly logger = new Logger(AdminsController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Get()
  list() {
    return this.prisma.user.findMany({ where: { role: 'ADMIN', deletedAt: null }, select: adminFields, orderBy: { name: 'asc' } });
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

  /** Cambia el nombre, pone un PIN nuevo (no hay recuperación de PIN), desactiva o reactiva. */
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { name?: string; pin?: string; active?: boolean },
    @Req() req: { user: AuthUser },
  ) {
    const me = req.user.sub;
    const admin = await this.prisma.user.findUnique({ where: { id } });
    if (!admin || admin.role !== 'ADMIN' || admin.deletedAt) throw new NotFoundException('Ese administrador no existe');
    if (body?.name !== undefined && !body.name.trim()) throw new BadRequestException('Falta el nombre');
    if (body?.pin !== undefined && !validPin(body.pin)) throw new BadRequestException('El PIN debe tener entre 4 y 8 dígitos');
    if (body?.active !== undefined && typeof body.active !== 'boolean') throw new BadRequestException('Estado inválido');
    if (body?.active === false && id === me) throw new ConflictException('No puedes desactivar tu propia cuenta');
    const pinHash = body?.pin ? await bcrypt.hash(body.pin, 10) : undefined;
    const closes = closesSessions(body ?? {});
    const updated = await this.prisma.$transaction(async (tx) => {
      if (body?.active === false) {
        // Dos administradores que se desactivan entre sí a la vez dejarían la oficina sin acceso: pasan de a uno.
        await tx.$queryRaw`SELECT id FROM "User" WHERE role = 'ADMIN' ORDER BY id FOR UPDATE`;
        const author = await tx.user.findUnique({ where: { id: me }, select: { active: true } });
        if (!author?.active) throw new UnauthorizedException(SESSION_CLOSED);
      }
      return tx.user.update({
        where: { id },
        data: { name: body?.name?.trim(), active: body?.active, pinHash, ...(closes ? { sessionVersion: { increment: 1 } } : {}) },
        select: adminFields,
      });
    });
    if (closes) this.realtime.closeSessions(id);
    const changes = [body?.pin && 'PIN nuevo', body?.active !== undefined && (body.active ? 'activo' : 'inactivo')].filter(Boolean);
    this.logger.log(`Administrador ${id} modificado por ${me}${changes.length ? ` (${changes.join(', ')})` : ''}`);
    return updated;
  }
}

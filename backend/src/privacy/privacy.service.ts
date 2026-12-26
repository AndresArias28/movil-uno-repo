import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

const DELETED_TEXT = 'Datos del conductor eliminados';

/** Ley 1581: eliminación de datos personales a pedido de su titular. No se puede deshacer. */
@Injectable()
export class PrivacyService {
  private readonly logger = new Logger(PrivacyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly config: ConfigService,
  ) {}

  /** Busca al cliente por su celular, para confirmar que es él antes de eliminarlo. */
  async findClient(phone: string) {
    const digits = phone.replace(/\D/g, '');
    const client = await this.prisma.client.findUnique({
      where: { phone: digits.length === 10 ? `57${digits}` : digits },
      select: { id: true, profileName: true, createdAt: true, _count: { select: { requests: true } } },
    });
    if (!client) throw new NotFoundException('No hay datos de un cliente con ese celular');
    return { id: client.id, name: client.profileName, since: client.createdAt, totalRequests: client._count.requests };
  }

  /** Borra al cliente con sus mensajes, ubicaciones y solicitudes. */
  async deleteClient(id: string, userId: string) {
    await this.prisma.$transaction(async (tx) => {
      // Con el cliente y sus solicitudes bloqueados, no entra un mensaje ni se asigna un viaje a mitad del borrado.
      const found = await tx.$queryRaw<unknown[]>`SELECT 1 FROM "Client" WHERE "id" = ${id} FOR UPDATE`;
      if (!found.length) throw new NotFoundException('Ese cliente no existe o ya se eliminó');
      const requests = await tx.$queryRaw<{ status: string }[]>`
        SELECT "status"::text AS "status" FROM "ServiceRequest" WHERE "clientId" = ${id} FOR UPDATE`;
      if (requests.some((r) => r.status !== 'FINALIZADA' && r.status !== 'CANCELADA')) {
        throw new ConflictException('El cliente tiene una solicitud abierta. Termínala o cancélala antes de eliminar sus datos.');
      }
      await tx.inboundMessage.deleteMany({ where: { clientId: id } });
      await tx.outboundMessage.deleteMany({ where: { clientId: id } });
      await tx.serviceRequest.deleteMany({ where: { clientId: id } }); // arrastra interesados e historial de estados
      await tx.client.delete({ where: { id } });
    });
    // Queda constancia de que se atendió, sin datos personales.
    this.logger.log(`Datos del cliente ${id} eliminados por ${userId}`);
    return { ok: true };
  }

  /**
   * Quita los datos de un conductor o administrador. La fila queda vacía, porque los servicios de los clientes y los
   * pagos registrados dependen de ella: se conservan sin decir de quién son.
   */
  async deleteUser(id: string, role: Role, userId: string) {
    if (id === userId) throw new ConflictException('No puedes eliminar tu propia cuenta');
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${id} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id } });
      if (!user || user.role !== role || user.deletedAt) throw new NotFoundException('Esa cuenta no existe o ya se eliminó');
      if (user.phone === this.config.get<string>('ADMIN_PHONE')) {
        // Al reiniciar, la API la volvería a crear con los datos del .env.
        throw new ConflictException('Es la cuenta principal. Primero hay que cambiar ADMIN_PHONE en el servidor.');
      }
      const active = await tx.serviceRequest.count({ where: { assignedDriverId: id, status: { in: ['ASIGNADA', 'EN_CURSO'] } } });
      if (active) throw new ConflictException('El conductor tiene un viaje a su cargo. Termínalo o cancélalo antes de eliminar sus datos.');

      // La confirmación que recibió cada cliente lleva el nombre, la placa y el celular del conductor.
      await tx.outboundMessage.updateMany({
        where: {
          OR: [
            { text: { contains: user.phone } },
            { request: { assignedDriverId: id }, source: 'SISTEMA', text: { contains: 'Conductor: ' } },
          ],
        },
        data: { text: DELETED_TEXT },
      });
      await tx.requestInterest.deleteMany({ where: { driverId: id } });
      await tx.driverPayment.updateMany({ where: { driverId: id }, data: { note: null } });
      await tx.user.update({
        where: { id },
        data: {
          name: 'Cuenta eliminada',
          phone: `eliminado-${id}`,
          pinHash: '',
          active: false,
          available: false,
          plate: null,
          carColor: null,
          monthlyFee: null,
          dueDay: null,
          deletedAt: new Date(),
          sessionVersion: { increment: 1 },
        },
      });
    });
    this.realtime.closeSessions(id);
    this.logger.log(`Datos de la cuenta ${id} eliminados por ${userId}`);
    return { ok: true };
  }
}

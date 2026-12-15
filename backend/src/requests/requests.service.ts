import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, RequestStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsService } from '../events/events.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';

const detail = { client: true, messages: { orderBy: { receivedAt: 'asc' as const } }, outbound: { orderBy: { sentAt: 'asc' as const } }, interests: { include: { driver: { select: { id: true, name: true, phone: true, movilNumber: true, plate: true } } }, orderBy: { createdAt: 'asc' as const } }, assignedDriver: { select: { id: true, name: true, phone: true, movilNumber: true, plate: true } } };

@Injectable()
export class RequestsService {
  constructor(private readonly prisma: PrismaService, private readonly events: EventsService, private readonly whatsapp: WhatsappService) {}

  list(status?: RequestStatus) {
    if (status && !Object.values(RequestStatus).includes(status)) throw new BadRequestException('Estado inválido');
    return this.prisma.serviceRequest.findMany({ where: status ? { status } : {}, include: { client: true, interests: true, assignedDriver: { select: { id: true, name: true, movilNumber: true } } }, orderBy: { createdAt: 'desc' } });
  }
  async one(id: string) {
    const request = await this.prisma.serviceRequest.findUnique({ where: { id }, include: detail });
    if (!request) throw new NotFoundException('Solicitud inexistente');
    return request;
  }
  open() { return this.prisma.serviceRequest.findMany({ where: { status: 'PUBLICADA', assignedDriverId: null }, include: { client: true, interests: { select: { driverId: true, createdAt: true } } }, orderBy: { createdAt: 'desc' } }); }
  mine(driverId: string) { return this.prisma.serviceRequest.findMany({ where: { assignedDriverId: driverId, status: { in: ['ASIGNADA', 'EN_CURSO'] } }, include: { client: true }, orderBy: { assignedAt: 'desc' } }); }

  async reply(id: string, text: string) {
    if (!text?.trim()) throw new BadRequestException('Escriba un mensaje');
    const request = await this.one(id);
    await this.whatsapp.sendToClient(request.clientId, id, text.trim());
    this.events.emit({ type: 'reply', requestId: id, audience: 'ADMIN' });
    return this.one(id);
  }

  async publish(id: string) {
    const changed = await this.prisma.serviceRequest.updateMany({ where: { id, status: { in: ['NUEVA', 'CANCELADA'] }, assignedDriverId: null }, data: { status: 'PUBLICADA', publishedAt: new Date() } });
    if (!changed.count) throw new ConflictException('No se puede publicar');
    this.events.emit({ type: 'published', requestId: id, audience: 'ALL_DRIVERS' });
    this.events.emit({ type: 'published', requestId: id, audience: 'ADMIN' });
    return this.one(id);
  }

  async interest(id: string, driverId: string) {
    try {
      await this.prisma.$transaction(async (tx) => {
        const request = await tx.serviceRequest.findUnique({ where: { id } });
        if (!request || request.status !== 'PUBLICADA' || request.assignedDriverId) throw new ConflictException('Solicitud no disponible');
        await tx.requestInterest.create({ data: { requestId: id, driverId } });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Ya manifestó interés');
      throw error;
    }
    this.events.emit({ type: 'interest', requestId: id, audience: 'ADMIN' });
    return { ok: true };
  }
  async withdraw(id: string, driverId: string) {
    const request = await this.prisma.serviceRequest.findUnique({ where: { id } });
    if (!request || request.status !== 'PUBLICADA') throw new ConflictException('Solicitud no disponible');
    await this.prisma.requestInterest.deleteMany({ where: { requestId: id, driverId } });
    this.events.emit({ type: 'interest', requestId: id, audience: 'ADMIN' });
    return { ok: true };
  }

  async assign(id: string, driverId: string) {
    if (!driverId) throw new BadRequestException('Conductor requerido');
    const request = await this.prisma.$transaction(async (tx) => {
      const current = await tx.serviceRequest.findUnique({ where: { id }, include: { interests: { include: { driver: true } }, client: true } });
      if (!current) throw new NotFoundException('Solicitud inexistente');
      if (!['NUEVA', 'PUBLICADA'].includes(current.status) || current.assignedDriverId) throw new ConflictException('Solicitud ya tomada');
      const chosen = current.interests.find((interest) => interest.driverId === driverId && interest.driver.active);
      if (!chosen) throw new BadRequestException('Conductor no interesado o inactivo');
      const updated = await tx.serviceRequest.updateMany({ where: { id, status: { in: ['NUEVA', 'PUBLICADA'] }, assignedDriverId: null }, data: { status: 'ASIGNADA', assignedDriverId: driverId, assignedAt: new Date() } });
      if (!updated.count) throw new ConflictException('Solicitud ya tomada');
      return { current, chosen };
    });
    this.events.emit({ type: 'asignado', requestId: id, audience: 'DRIVER', driverId });
    for (const other of request.current.interests.filter((i) => i.driverId !== driverId)) this.events.emit({ type: 'tomado', requestId: id, audience: 'DRIVER', driverId: other.driverId });
    this.events.emit({ type: 'asignado', requestId: id, audience: 'ADMIN' });
    await this.whatsapp.sendToClient(request.current.clientId, id, `Uno-Móvil: tu servicio está confirmado. Conductor: ${request.chosen.driver.name}. Móvil: ${request.chosen.driver.movilNumber ?? 'por confirmar'}.`);
    return this.one(id);
  }

  async status(id: string, status: RequestStatus) {
    if (status !== 'CANCELADA') throw new BadRequestException('Use las acciones del conductor para avanzar el servicio');
    const old = await this.prisma.serviceRequest.findUnique({ where: { id } });
    if (!old) throw new NotFoundException('Solicitud inexistente');
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.serviceRequest.updateMany({ where: { id, status: { in: ['NUEVA', 'PUBLICADA', 'ASIGNADA', 'EN_CURSO'] } }, data: { status, assignedDriverId: null, assignedAt: null, startedAt: null, finishedAt: null } });
      if (!changed.count) throw new ConflictException('No se puede cancelar');
      await tx.requestInterest.deleteMany({ where: { requestId: id } });
    });
    const request = await this.one(id);
    this.events.emit({ type: 'cancelada', requestId: id, audience: 'ADMIN' });
    this.events.emit({ type: 'tomado', requestId: id, audience: 'ALL_DRIVERS' });
    if (old.assignedDriverId) this.events.emit({ type: 'cancelada', requestId: id, audience: 'DRIVER', driverId: old.assignedDriverId });
    return request;
  }
  async advance(id: string, driverId: string, action: 'start' | 'finish') {
    const from = action === 'start' ? 'ASIGNADA' : 'EN_CURSO';
    const to = action === 'start' ? 'EN_CURSO' : 'FINALIZADA';
    const changed = await this.prisma.serviceRequest.updateMany({ where: { id, assignedDriverId: driverId, status: from }, data: { status: to, ...(action === 'start' ? { startedAt: new Date() } : { finishedAt: new Date() }) } });
    if (!changed.count) throw new ConflictException('Viaje no disponible en este estado');
    this.events.emit({ type: to.toLowerCase(), requestId: id, audience: 'ADMIN' });
    this.events.emit({ type: to.toLowerCase(), requestId: id, audience: 'DRIVER', driverId });
    return this.one(id);
  }
}

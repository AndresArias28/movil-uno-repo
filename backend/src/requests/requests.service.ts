import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, RequestStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

const OPEN: RequestStatus[] = ['NUEVA', 'PUBLICADA', 'ASIGNADA', 'EN_CURSO'];

const summaryInclude = {
  client: { select: { id: true, phone: true, profileName: true, _count: { select: { requests: true } } } },
  messages: { orderBy: { receivedAt: 'desc' }, take: 1, select: { type: true, text: true, receivedAt: true } },
} satisfies Prisma.ServiceRequestInclude;

type Summary = Prisma.ServiceRequestGetPayload<{ include: typeof summaryInclude }>;

/** Forma que recibe la app para cada solicitud en la bandeja. */
function toSummary(r: Summary) {
  return {
    id: r.id,
    status: r.status,
    address: r.address,
    latitude: r.latitude,
    longitude: r.longitude,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    answeredFromPhoneAt: r.answeredFromPhoneAt,
    client: {
      id: r.client.id,
      phone: r.client.phone,
      name: r.client.profileName,
      totalRequests: r.client._count.requests,
    },
    lastMessage: r.messages[0] ?? null,
  };
}

export type RequestSummary = ReturnType<typeof toSummary>;

@Injectable()
export class RequestsService {
  constructor(private readonly prisma: PrismaService, private readonly realtime: RealtimeGateway) {}

  /** Bandeja: abiertas (por defecto) o todas las de hoy. */
  async list(scope: 'open' | 'today' = 'open'): Promise<RequestSummary[]> {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const where: Prisma.ServiceRequestWhereInput =
      scope === 'today' ? { createdAt: { gte: startOfDay } } : { status: { in: OPEN } };
    const rows = await this.prisma.serviceRequest.findMany({
      where,
      include: summaryInclude,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map(toSummary);
  }

  async summary(id: string): Promise<RequestSummary> {
    const r = await this.prisma.serviceRequest.findUnique({ where: { id }, include: summaryInclude });
    if (!r) throw new NotFoundException();
    return toSummary(r);
  }

  /** Detalle con la conversación completa (mensajes del cliente y respuestas). */
  async detail(id: string) {
    const r = await this.prisma.serviceRequest.findUnique({
      where: { id },
      include: {
        ...summaryInclude,
        messages: { orderBy: { receivedAt: 'asc' } },
        outbound: { orderBy: { sentAt: 'asc' } },
      },
    });
    if (!r) throw new NotFoundException();
    const conversation = [
      ...r.messages.map((m) => ({ id: m.id, direction: 'IN' as const, type: m.type, text: m.text, latitude: m.latitude, longitude: m.longitude, at: m.receivedAt })),
      ...r.outbound.map((m) => ({ id: m.id, direction: 'OUT' as const, source: m.source, type: m.type, text: m.text, at: m.sentAt })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
    const { messages, outbound, ...rest } = r;
    return { ...toSummary({ ...rest, messages: messages.slice(-1).reverse() } as Summary), conversation };
  }

  async update(id: string, data: { address?: string; status?: RequestStatus }) {
    const patch: Prisma.ServiceRequestUpdateInput = {};
    if (data.address !== undefined) patch.address = data.address?.trim() || null;
    if (data.status !== undefined) {
      // En esta fase la administradora solo puede cancelar; asignar llega con la app del conductor.
      if (data.status !== 'CANCELADA') throw new BadRequestException('Estado no permitido');
      patch.status = 'CANCELADA';
    }
    await this.prisma.serviceRequest.update({ where: { id }, data: patch }).catch(() => {
      throw new NotFoundException();
    });
    return this.notifyChanged(id, false);
  }

  /** Avisa a la bandeja de la administradora que una solicitud se creó o cambió. */
  async notifyChanged(id: string, isNew: boolean) {
    const s = await this.summary(id);
    this.realtime.toAdmins(isNew ? 'request.created' : 'request.updated', s);
    return s;
  }
}

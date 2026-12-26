import { BadGatewayException, BadRequestException, ConflictException, GoneException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma, RequestStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { WhatsappLines } from '../whatsapp/whatsapp-lines';
import { maskPhones } from '../common/redact';
import { MediaFile } from '../messaging/messaging-provider';

const OPEN: RequestStatus[] = ['NUEVA', 'PUBLICADA', 'ASIGNADA', 'EN_CURSO'];

/** Tipos de mensaje cuyo archivo se puede abrir en la app. */
const MEDIA_TYPES = ['audio', 'image'];
/** Meta borra los archivos recibidos a los 7 días. */
const MEDIA_TTL_MS = 7 * 24 * 60 * 60_000;

/** Id del archivo en Meta, tomado del mensaje original. Null si el mensaje no trae uno que se pueda abrir. */
function mediaId(m: { type: string; raw: Prisma.JsonValue }): string | null {
  if (!MEDIA_TYPES.includes(m.type)) return null;
  const id = (m.raw as Record<string, { id?: unknown } | undefined> | null)?.[m.type]?.id;
  return typeof id === 'string' && id ? id : null;
}

const driverSelect = { id: true, name: true, phone: true, plate: true, carColor: true } satisfies Prisma.UserSelect;

const summaryInclude = {
  client: { select: { id: true, phone: true, profileName: true, _count: { select: { requests: true } } } },
  messages: { orderBy: { receivedAt: 'desc' }, take: 1, select: { type: true, text: true, receivedAt: true } },
  interests: { orderBy: { createdAt: 'asc' }, select: { createdAt: true, driver: { select: driverSelect } } },
  assignedDriver: { select: driverSelect },
} satisfies Prisma.ServiceRequestInclude;

type Summary = Prisma.ServiceRequestGetPayload<{ include: typeof summaryInclude }>;

/** Forma que recibe la app para cada solicitud en la bandeja. */
function toSummary(r: Summary, lines: WhatsappLines) {
  return {
    id: r.id,
    status: r.status,
    address: r.address,
    latitude: r.latitude,
    longitude: r.longitude,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    answeredFromPhoneAt: r.answeredFromPhoneAt,
    line: lines.labelFor(r.phoneNumberId),
    client: {
      id: r.client.id,
      phone: r.client.phone,
      name: r.client.profileName,
      totalRequests: r.client._count.requests,
    },
    lastMessage: r.messages[0] ?? null,
    assignedDriver: r.assignedDriver,
    assignedAt: r.assignedAt,
    interested: r.interests.map((i) => ({ ...i.driver, at: i.createdAt })),
  };
}

export type RequestSummary = ReturnType<typeof toSummary>;

/**
 * Lo que recibe un conductor. Ley 1581: el nombre y el celular del cliente solo le llegan al conductor asignado,
 * y nadie recibe los datos de los otros conductores que se reportaron.
 * Los campos van vacíos en vez de quitarse porque las apps ya instaladas no abren la lista sin ellos.
 */
function forDriver(r: RequestSummary, driverId?: string): RequestSummary {
  const mine = !!driverId && r.assignedDriver?.id === driverId;
  const interested = r.interested.map((d) =>
    d.id === driverId ? d : { id: '', name: '', phone: '', plate: null, carColor: null, at: d.at },
  );
  if (mine) return { ...r, interested };
  return {
    ...r,
    client: { id: '', phone: '', name: null, totalRequests: 0 },
    // El cliente puede escribir un celular dentro del mensaje.
    // shortcut: un número escrito con espacios, o un nombre, no se detectan.
    lastMessage: r.lastMessage && { ...r.lastMessage, text: r.lastMessage.text && maskPhones(r.lastMessage.text) },
    assignedDriver: null,
    interested,
  };
}

@Injectable()
export class RequestsService {
  private readonly logger = new Logger(RequestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly whatsapp: WhatsappService,
    private readonly lines: WhatsappLines,
  ) {}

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
    return rows.map((r) => toSummary(r, this.lines));
  }

  async summary(id: string): Promise<RequestSummary> {
    const r = await this.prisma.serviceRequest.findUnique({ where: { id }, include: summaryInclude });
    if (!r) throw new NotFoundException();
    return toSummary(r, this.lines);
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
      ...r.messages.map((m) => ({ id: m.id, direction: 'IN' as const, type: m.type, text: m.text, line: this.lines.labelFor(m.phoneNumberId), latitude: m.latitude, longitude: m.longitude, hasMedia: mediaId(m) !== null, at: m.receivedAt })),
      ...r.outbound.map((m) => ({ id: m.id, direction: 'OUT' as const, source: m.source, type: m.type, text: m.text, line: this.lines.labelFor(m.phoneNumberId), at: m.sentAt })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
    const { messages, outbound, ...rest } = r;
    return { ...toSummary({ ...rest, messages: messages.slice(-1).reverse() } as Summary, this.lines), conversation };
  }

  /** Nota de voz o foto que mandó el cliente. */
  async media(id: string, messageId: string): Promise<MediaFile> {
    const m = await this.prisma.inboundMessage.findFirst({
      where: { id: messageId, requestId: id },
      select: { type: true, raw: true, receivedAt: true },
    });
    const fileId = m && mediaId(m);
    if (!fileId) throw new NotFoundException('Ese mensaje no tiene un archivo para abrir');
    if (Date.now() - m.receivedAt.getTime() > MEDIA_TTL_MS) {
      throw new GoneException('El archivo ya no está disponible: WhatsApp lo borra a los 7 días');
    }
    let file: MediaFile | null;
    try {
      file = await this.whatsapp.getMedia(fileId);
    } catch (e) {
      // Siempre 502, aunque Meta responda 401: para la app un 401 significa que se cerró la sesión.
      this.logger.error(`No se pudo traer el archivo del mensaje ${messageId}: ${maskPhones((e as Error).message)}`);
      throw new BadGatewayException('No se pudo traer el archivo de WhatsApp. Intenta de nuevo.');
    }
    if (!file) throw new ServiceUnavailableException('WhatsApp no está configurado en el servidor');
    return file;
  }

  async update(id: string, data: { address?: string; status?: RequestStatus }, userId: string) {
    const patch: Prisma.ServiceRequestUpdateInput = {};
    if (data.address !== undefined) patch.address = data.address?.trim() || null;
    if (data.status !== undefined) {
      // En esta fase la administradora solo puede cancelar; asignar llega con la app del conductor.
      // Avanzar el servicio es cosa del conductor; la administradora solo cancela.
      if (data.status !== 'CANCELADA') throw new BadRequestException('Estado no permitido');
      patch.status = 'CANCELADA';
      patch.assignedDriver = { disconnect: true };
      patch.assignedAt = null;
      patch.startedAt = null;
      patch.finishedAt = null;
    }
    const previous = await this.prisma.$transaction(async (tx) => {
      // Bloquea la fila: el conductor puede estar arrancando o terminando el viaje en este momento.
      await tx.$queryRaw`SELECT 1 FROM "ServiceRequest" WHERE "id" = ${id} FOR UPDATE`;
      const current = await tx.serviceRequest.findUnique({ where: { id }, select: { status: true, assignedDriverId: true } });
      if (!current) throw new NotFoundException();
      if (patch.status === 'CANCELADA' && current.status === 'FINALIZADA') {
        throw new ConflictException('El servicio ya finalizó y no se puede cancelar');
      }
      await tx.serviceRequest.update({ where: { id }, data: patch });
      if (patch.status === 'CANCELADA') {
        await tx.requestInterest.deleteMany({ where: { requestId: id } });
        // Repetir la cancelación (ej. un reintento con mala señal) no es otro cambio.
        if (current.status !== 'CANCELADA') {
          await tx.requestStatusChange.create({
            data: { requestId: id, fromStatus: current.status, toStatus: 'CANCELADA', userId, at: new Date() },
          });
        }
      }
      return current;
    });
    if (patch.status === 'CANCELADA') {
      this.realtime.toDrivers('request.taken', { id });
      if (previous.assignedDriverId) this.realtime.toUser(previous.assignedDriverId, 'request.cancelled', { id });
    }
    const summary = await this.notifyChanged(id, false);
    if (patch.address !== undefined) this.notifyDrivers(summary);
    return summary;
  }

  /** Respuesta que la administradora le escribe al cliente desde la app. */
  async reply(id: string, text: string): Promise<RequestSummary> {
    if (!text?.trim()) throw new BadRequestException('Escriba un mensaje');
    const r = await this.prisma.serviceRequest.findUnique({ where: { id }, select: { clientId: true } });
    if (!r) throw new NotFoundException();
    await this.whatsapp.sendToClient(r.clientId, id, text.trim());
    return this.notifyChanged(id, false);
  }

  /** Lo que ve el conductor: publicadas y sin asignar. */
  async listForDriver(driverId: string): Promise<RequestSummary[]> {
    const rows = await this.prisma.serviceRequest.findMany({
      where: { status: 'PUBLICADA', assignedDriverId: null },
      include: summaryInclude,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => forDriver(toSummary(r, this.lines), driverId));
  }

  /** El viaje que el conductor tiene a su cargo. */
  async mine(driverId: string): Promise<RequestSummary | null> {
    const r = await this.prisma.serviceRequest.findFirst({
      where: { assignedDriverId: driverId, status: { in: ['ASIGNADA', 'EN_CURSO'] } },
      include: summaryInclude,
      orderBy: { assignedAt: 'desc' },
    });
    return r ? forDriver(toSummary(r, this.lines), driverId) : null;
  }

  /** El conductor se reporta interesado en el viaje. */
  async interest(id: string, driverId: string) {
    const r = await this.prisma.serviceRequest.findUnique({ where: { id }, select: { status: true, assignedDriverId: true } });
    if (!r || r.status !== 'PUBLICADA' || r.assignedDriverId) throw new ConflictException('El viaje ya no está disponible');
    try {
      await this.prisma.requestInterest.create({ data: { requestId: id, driverId } });
    } catch (e) {
      // Reportarse dos veces no es un error para el conductor: ya quedó anotado.
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
    }
    await this.notifyChanged(id, false);
    return { ok: true };
  }

  async withdraw(id: string, driverId: string) {
    await this.prisma.requestInterest.deleteMany({ where: { requestId: id, driverId } });
    await this.notifyChanged(id, false);
    return { ok: true };
  }

  /**
   * La administradora asigna el viaje a uno de los interesados. Es la operación delicada:
   * va en transacción y falla con 409 si alguien ya lo tomó, en vez de reasignar en silencio.
   */
  async assign(id: string, driverId: string, userId: string): Promise<RequestSummary> {
    if (!driverId) throw new BadRequestException('Falta el conductor');
    const { clientId, driver, others } = await this.prisma.$transaction(async (tx) => {
      const current = await tx.serviceRequest.findUnique({
        where: { id },
        include: { interests: { include: { driver: true } } },
      });
      if (!current) throw new NotFoundException();
      if (current.assignedDriverId || !['NUEVA', 'PUBLICADA'].includes(current.status)) {
        throw new ConflictException('El viaje ya fue asignado o cancelado');
      }
      const chosen = current.interests.find((i) => i.driverId === driverId);
      if (!chosen || !chosen.driver.active) throw new BadRequestException('Ese conductor no se reportó o está inactivo');
      const changed = await tx.serviceRequest.updateMany({
        where: { id, assignedDriverId: null, status: { in: ['NUEVA', 'PUBLICADA'] } },
        data: { status: 'ASIGNADA', assignedDriverId: driverId, assignedAt: new Date() },
      });
      if (!changed.count) throw new ConflictException('El viaje ya fue asignado');
      await tx.requestStatusChange.create({
        data: { requestId: id, fromStatus: current.status, toStatus: 'ASIGNADA', userId, at: new Date() },
      });
      return {
        clientId: current.clientId,
        driver: chosen.driver,
        others: current.interests.filter((i) => i.driverId !== driverId).map((i) => i.driverId),
      };
    });

    const summary = await this.notifyChanged(id, false);
    this.realtime.toUser(driverId, 'request.assigned', forDriver(summary, driverId));
    for (const other of others) this.realtime.toUser(other, 'request.taken', { id });
    this.realtime.toDrivers('request.taken', { id });
    // Fuera de la transacción: si Meta falla, la asignación no se deshace.
    const car = [driver.plate, driver.carColor].filter(Boolean).join(' ');
    await this.whatsapp.sendToClient(
      clientId,
      id,
      `Uno-Móvil: tu servicio está confirmado. Conductor: ${driver.name}${car ? `. Móvil: ${car}` : ''}. Teléfono: ${driver.phone}.`,
    );
    return summary;
  }

  /** El conductor reporta que arrancó o que terminó el viaje. */
  async advance(id: string, driverId: string, action: 'start' | 'finish'): Promise<RequestSummary> {
    const from: RequestStatus = action === 'start' ? 'ASIGNADA' : 'EN_CURSO';
    const to: RequestStatus = action === 'start' ? 'EN_CURSO' : 'FINALIZADA';
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.serviceRequest.updateMany({
        where: { id, assignedDriverId: driverId, status: from },
        data: { status: to, ...(action === 'start' ? { startedAt: new Date() } : { finishedAt: new Date() }) },
      });
      if (!changed.count) throw new ConflictException('El viaje no está en ese estado');
      await tx.requestStatusChange.create({
        data: { requestId: id, fromStatus: from, toStatus: to, userId: driverId, at: new Date() },
      });
    });
    const summary = forDriver(await this.notifyChanged(id, false), driverId);
    this.realtime.toUser(driverId, 'request.updated', summary);
    return summary;
  }

  /** Llegó un mensaje del cliente: puede traer la ubicación o cambiar el texto que ve el conductor. */
  async notifyMessage(id: string, isNew: boolean): Promise<RequestSummary> {
    const summary = await this.notifyChanged(id, isNew);
    if (!isNew) this.notifyDrivers(summary); // la nueva ya salió como request.published
    return summary;
  }

  /** La app del conductor recarga su lista al recibir el aviso: basta el id, sin datos del cliente. */
  private notifyDrivers({ id, status, assignedDriver }: RequestSummary) {
    if (assignedDriver) this.realtime.toUser(assignedDriver.id, 'request.updated', { id });
    else if (status === 'PUBLICADA') this.realtime.toDrivers('request.updated', { id });
  }

  /** Avisa a la bandeja de la administradora que una solicitud se creó o cambió. */
  async notifyChanged(id: string, isNew: boolean) {
    const s = await this.summary(id);
    this.realtime.toAdmins(isNew ? 'request.created' : 'request.updated', s);
    if (isNew) this.realtime.toDrivers('request.published', forDriver(s));
    return s;
  }
}

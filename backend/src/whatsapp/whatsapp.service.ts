import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, RequestStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MESSAGING_PROVIDER, MessagingProvider } from '../messaging/messaging-provider';
import { ParsedEcho, ParsedMessage } from './webhook-parser';
import { EventsService } from '../events/events.service';

const OPEN_STATUSES: RequestStatus[] = ['NUEVA', 'PUBLICADA', 'ASIGNADA', 'EN_CURSO'];

type Tx = Prisma.TransactionClient;

const isDuplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(MESSAGING_PROVIDER) private readonly messaging: MessagingProvider,
    private readonly config: ConfigService,
    private readonly events: EventsService,
  ) {}

  private openRequest(tx: Tx, clientId: string) {
    const windowMin = Number(this.config.get('REQUEST_WINDOW_MINUTES', 30));
    return tx.serviceRequest.findFirst({
      where: { clientId, status: { in: OPEN_STATUSES }, createdAt: { gte: new Date(Date.now() - windowMin * 60_000) } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Guarda el mensaje, registra o actualiza al cliente y lo asocia a su solicitud abierta
   * (o crea una nueva).
   */
  async handle(
    msg: ParsedMessage,
  ): Promise<{ duplicate: boolean; newRequest: boolean; requestId?: string; clientId?: string }> {
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const client = await tx.client.upsert({
          where: { phone: msg.from },
          create: { phone: msg.from, profileName: msg.profileName },
          update: msg.profileName ? { profileName: msg.profileName } : {},
        });

        let request = await this.openRequest(tx, client.id);
        const newRequest = !request;
        if (!request) {
          request = await tx.serviceRequest.create({ data: { clientId: client.id, status: 'PUBLICADA', publishedAt: new Date() } });
        }
        if (msg.latitude != null && msg.longitude != null) {
          await tx.serviceRequest.update({
            where: { id: request.id },
            data: { latitude: msg.latitude, longitude: msg.longitude, address: msg.address ?? request.address },
          });
        }

        await tx.inboundMessage.create({
          data: {
            waId: msg.waId,
            clientId: client.id,
            requestId: request.id,
            type: msg.type,
            text: msg.text,
            latitude: msg.latitude,
            longitude: msg.longitude,
            sentAt: msg.sentAt,
            raw: msg.raw as Prisma.InputJsonValue,
          },
        });
        return { duplicate: false, newRequest, requestId: request.id, clientId: client.id };
      });
      if (result.requestId) {
        this.events.emit({ type: result.newRequest ? 'published' : 'message', requestId: result.requestId, audience: 'ADMIN' });
        if (result.newRequest) this.events.emit({ type: 'published', requestId: result.requestId, audience: 'ALL_DRIVERS' });
        else {
          const assigned = await this.prisma.serviceRequest.findUnique({ where: { id: result.requestId }, select: { assignedDriverId: true } });
          if (assigned?.assignedDriverId) this.events.emit({ type: 'message', requestId: result.requestId, audience: 'DRIVER', driverId: assigned.assignedDriverId });
        }
      }
      return result;
    } catch (e) {
      // Meta reintenta webhooks: si el mensaje ya estaba guardado, se ignora.
      if (isDuplicate(e)) return { duplicate: true, newRequest: false };
      throw e;
    }
  }

  /**
   * Respuesta enviada a mano desde el celular (coexistencia): se guarda en el historial y
   * se marca la solicitud abierta como respondida desde el celular.
   */
  async handleEcho(echo: ParsedEcho): Promise<{ duplicate: boolean; requestId?: string }> {
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const client = await tx.client.upsert({ where: { phone: echo.to }, create: { phone: echo.to }, update: {} });
        const request = await this.openRequest(tx, client.id);
        if (request && !request.answeredFromPhoneAt) {
          await tx.serviceRequest.update({ where: { id: request.id }, data: { answeredFromPhoneAt: new Date() } });
        }
        await tx.outboundMessage.create({
          data: {
            waId: echo.waId,
            clientId: client.id,
            requestId: request?.id,
            source: 'CELULAR',
            type: echo.type,
            text: echo.text,
            raw: echo.raw as Prisma.InputJsonValue,
            sentAt: echo.sentAt,
          },
        });
        return { duplicate: false, requestId: request?.id };
      });
      if (result.requestId) this.events.emit({ type: 'reply', requestId: result.requestId, audience: 'ADMIN' });
      return result;
    } catch (e) {
      if (isDuplicate(e)) return { duplicate: true };
      throw e;
    }
  }

  async acknowledge(to: string, clientId: string, requestId?: string): Promise<void> {
    const text = this.config.get<string>(
      'AUTO_REPLY_TEXT',
      'Uno-Móvil: recibimos tu solicitud. En un momento te confirmamos el carro asignado.',
    );
    await this.sendToClient(clientId, requestId, text, to);
  }

  async sendToClient(clientId: string, requestId: string | undefined, text: string, phone?: string): Promise<void> {
    try {
      const to = phone ?? (await this.prisma.client.findUniqueOrThrow({ where: { id: clientId } })).phone;
      const sent = await this.messaging.sendText(to, text);
      if (!sent) return;
      await this.prisma.outboundMessage.create({
        data: { waId: sent.id || null, clientId, requestId, source: 'SISTEMA', type: 'text', text },
      });
    } catch (e) {
      this.logger.error(`No se pudo enviar el mensaje al cliente ${clientId}: ${(e as Error).message}`);
    }
  }
}

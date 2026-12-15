import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeliveryStatus, Prisma, RequestStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MESSAGING_PROVIDER, MessagingProvider } from '../messaging/messaging-provider';
import { ParsedEcho, ParsedMessage, ParsedStatus } from './webhook-parser';
import { maskPhones } from '../common/redact';

const OPEN_STATUSES: RequestStatus[] = ['NUEVA', 'PUBLICADA', 'ASIGNADA', 'EN_CURSO'];

/**
 * Estados que cada estado nuevo puede reemplazar. Meta no garantiza el orden ni la entrega única
 * de los avisos: un "entregado" que llega después de "leído" no debe retroceder el estado.
 */
const REPLACEABLE: Record<DeliveryStatus, DeliveryStatus[]> = {
  ENVIADO: [],
  ENTREGADO: ['ENVIADO'],
  LEIDO: ['ENVIADO', 'ENTREGADO'],
  FALLIDO: ['ENVIADO', 'ENTREGADO'],
};

type Tx = Prisma.TransactionClient;

const isDuplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(MESSAGING_PROVIDER) private readonly messaging: MessagingProvider,
    private readonly config: ConfigService,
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
      return await this.prisma.$transaction(async (tx) => {
        const client = await tx.client.upsert({
          where: { phone: msg.from },
          create: { phone: msg.from, profileName: msg.profileName },
          update: msg.profileName ? { profileName: msg.profileName } : {},
        });

        let request = await this.openRequest(tx, client.id);
        const newRequest = !request;
        if (!request) {
          // Nace publicada: los conductores deben verla apenas el cliente la pide.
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
      return await this.prisma.$transaction(async (tx) => {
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
    } catch (e) {
      if (isDuplicate(e)) return { duplicate: true };
      throw e;
    }
  }

  /**
   * Actualiza el estado de entrega de un mensaje enviado por la API. Idempotente: repetir el
   * mismo aviso o recibirlo fuera de orden no cambia nada. Mensajes desconocidos se ignoran.
   */
  async handleStatus(s: ParsedStatus): Promise<{ updated: boolean }> {
    const { count } = await this.prisma.outboundMessage.updateMany({
      where: {
        waId: s.waId,
        OR: [{ deliveryStatus: null }, { deliveryStatus: { in: REPLACEABLE[s.status] } }],
      },
      data: {
        deliveryStatus: s.status,
        deliveryStatusAt: s.at ?? new Date(),
        errorCode: s.status === 'FALLIDO' ? s.errorCode ?? null : undefined,
      },
    });
    if (s.status === 'FALLIDO') {
      // El título de error viene de Meta y podría repetir el número del destinatario.
      this.logger.warn(maskPhones(`Mensaje ${s.waId} no entregado: ${s.errorCode ?? '?'} ${s.errorTitle ?? ''}`.trim()));
    }
    return { updated: count > 0 };
  }

  acknowledge(to: string, clientId: string, requestId?: string): Promise<void> {
    const text = this.config.get<string>(
      'AUTO_REPLY_TEXT',
      'Uno-Móvil: recibimos tu solicitud. En un momento te confirmamos el carro asignado.',
    );
    return this.send(to, clientId, text, requestId);
  }

  /** Le escribe al cliente por su id (respuesta de la administradora, confirmación de asignación). */
  async sendToClient(clientId: string, requestId: string | undefined, text: string): Promise<void> {
    const client = await this.prisma.client.findUnique({ where: { id: clientId }, select: { phone: true } });
    if (!client) return;
    return this.send(client.phone, clientId, text, requestId);
  }

  /** Envía y guarda en el historial. No lanza: WhatsApp caído no debe tumbar la operación. */
  private async send(to: string, clientId: string, text: string, requestId?: string): Promise<void> {
    try {
      const sent = await this.messaging.sendText(to, text);
      if (!sent) return;
      await this.prisma.outboundMessage.create({
        data: { waId: sent.id || null, clientId, requestId, source: 'SISTEMA', type: 'text', text, deliveryStatus: 'ENVIADO' },
      });
    } catch (e) {
      this.logger.error(`No se pudo enviar la confirmación al cliente ${clientId}: ${maskPhones((e as Error).message)}`);
    }
  }
}

import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeliveryStatus, Prisma, RequestStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MediaFile, MESSAGING_PROVIDER, MessagingProvider } from '../messaging/messaging-provider';
import { ParsedEcho, ParsedMessage, ParsedStatus } from './webhook-parser';
import { maskPhones } from '../common/redact';
import { WhatsappLines } from './whatsapp-lines';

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

/** Otro mensaje simultáneo registró primero al cliente: no es un reintento de Meta. */
const isClientRace = (e: unknown) =>
  isDuplicate(e) && ((e as Prisma.PrismaClientKnownRequestError).meta?.target as string[] | undefined)?.includes('phone');

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(MESSAGING_PROVIDER) private readonly messaging: MessagingProvider,
    private readonly config: ConfigService,
    private readonly lines: WhatsappLines,
  ) {}

  /** Si dos mensajes de un cliente nuevo llegan a la vez, el que pierde se repite: ya encuentra al cliente. */
  private async transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(fn);
    } catch (e) {
      if (isClientRace(e)) return this.prisma.$transaction(fn);
      throw e;
    }
  }

  /**
   * Servicio abierto del cliente: mientras lo tenga, todo lo que escriba sigue en ese chat.
   * Uno olvidado, sin mensajes ni cambios en `REQUEST_INACTIVITY_HOURS`, no cuenta: si absorbiera
   * el pedido de otro día, los conductores no se enterarían.
   */
  private openRequest(tx: Tx, clientId: string) {
    const hours = Number(this.config.get('REQUEST_INACTIVITY_HOURS', 12));
    const since = { gte: new Date(Date.now() - hours * 3_600_000) };
    return tx.serviceRequest.findFirst({
      where: {
        clientId,
        status: { in: OPEN_STATUSES },
        OR: [{ updatedAt: since }, { messages: { some: { receivedAt: since } } }, { outbound: { some: { sentAt: since } } }],
      },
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
      return await this.transaction(async (tx) => {
        const client = await tx.client.upsert({
          where: { phone: msg.from },
          create: { phone: msg.from, profileName: msg.profileName },
          update: msg.profileName ? { profileName: msg.profileName } : {},
        });

        let request = await this.openRequest(tx, client.id);
        const newRequest = !request;
        if (!request) {
          // Nace publicada: los conductores deben verla apenas el cliente la pide.
          request = await tx.serviceRequest.create({
            data: {
              clientId: client.id,
              phoneNumberId: msg.phoneNumberId,
              status: 'PUBLICADA',
              publishedAt: new Date(),
              statusChanges: { create: { toStatus: 'PUBLICADA' } }, // sin usuario: la creó el cliente
            },
          });
        }
        if (msg.phoneNumberId && msg.phoneNumberId !== request.phoneNumberId) {
          // Escribió por otra línea: sigue siendo el mismo servicio, pero se le responde por la última que usó.
          await tx.serviceRequest.update({ where: { id: request.id }, data: { phoneNumberId: msg.phoneNumberId } });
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
            phoneNumberId: msg.phoneNumberId,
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
      return await this.transaction(async (tx) => {
        const client = await tx.client.upsert({ where: { phone: echo.to }, create: { phone: echo.to }, update: {} });
        const request = await this.openRequest(tx, client.id);
        if (request && !request.answeredFromPhoneAt) {
          await tx.serviceRequest.update({ where: { id: request.id }, data: { answeredFromPhoneAt: new Date() } });
        }
        await tx.outboundMessage.create({
          data: {
            waId: echo.waId,
            phoneNumberId: echo.phoneNumberId,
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

  /** Acuse automático, por la misma línea a la que escribió el cliente. */
  acknowledge(to: string, clientId: string, requestId?: string, from?: string): Promise<void> {
    const text = this.config.get<string>(
      'AUTO_REPLY_TEXT',
      'Uno-Móvil: recibimos tu solicitud. En un momento te confirmamos el carro asignado.',
    );
    return this.send(to, clientId, text, requestId, from);
  }

  /**
   * Le escribe al cliente por su id (respuesta de la administradora, confirmación de asignación),
   * desde la línea por la que llegó la solicitud.
   */
  async sendToClient(clientId: string, requestId: string | undefined, text: string): Promise<void> {
    const client = await this.prisma.client.findUnique({ where: { id: clientId }, select: { phone: true } });
    if (!client) return;
    const request = requestId
      ? await this.prisma.serviceRequest.findUnique({ where: { id: requestId }, select: { phoneNumberId: true } })
      : null;
    return this.send(client.phone, clientId, text, requestId, request?.phoneNumberId ?? undefined);
  }

  /** Descarga un archivo del cliente. No se guarda copia en el servidor: se pide a Meta cada vez. */
  getMedia(mediaId: string): Promise<MediaFile | null> {
    return this.messaging.getMedia(mediaId);
  }

  /** Envía y guarda en el historial. No lanza: WhatsApp caído no debe tumbar la operación. */
  private async send(to: string, clientId: string, text: string, requestId?: string, from = this.lines.main?.id): Promise<void> {
    try {
      const sent = await this.messaging.sendText(to, text, from);
      if (!sent) return;
      await this.prisma.outboundMessage.create({
        data: { waId: sent.id || null, clientId, requestId, phoneNumberId: from, source: 'SISTEMA', type: 'text', text, deliveryStatus: 'ENVIADO' },
      });
    } catch (e) {
      this.logger.error(`No se pudo enviar la confirmación al cliente ${clientId}: ${maskPhones((e as Error).message)}`);
    }
  }
}

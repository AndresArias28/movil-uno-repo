import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, RequestStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MESSAGING_PROVIDER, MessagingProvider } from '../messaging/messaging-provider';
import { ParsedMessage } from './webhook-parser';

const OPEN_STATUSES: RequestStatus[] = ['NUEVA', 'PUBLICADA', 'ASIGNADA', 'EN_CURSO'];

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(MESSAGING_PROVIDER) private readonly messaging: MessagingProvider,
    private readonly config: ConfigService,
  ) {}

  /**
   * Guarda el mensaje, registra o actualiza al cliente y lo asocia a su solicitud abierta
   * (o crea una nueva). Devuelve si se creó una solicitud nueva.
   */
  async handle(msg: ParsedMessage): Promise<{ duplicate: boolean; newRequest: boolean; requestId?: string }> {
    const windowMin = Number(this.config.get('REQUEST_WINDOW_MINUTES', 30));
    try {
      return await this.prisma.$transaction(async (tx) => {
        const client = await tx.client.upsert({
          where: { phone: msg.from },
          create: { phone: msg.from, profileName: msg.profileName },
          update: msg.profileName ? { profileName: msg.profileName } : {},
        });

        let request = await tx.serviceRequest.findFirst({
          where: {
            clientId: client.id,
            status: { in: OPEN_STATUSES },
            createdAt: { gte: new Date(Date.now() - windowMin * 60_000) },
          },
          orderBy: { createdAt: 'desc' },
        });
        const newRequest = !request;
        if (!request) {
          request = await tx.serviceRequest.create({ data: { clientId: client.id } });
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
        return { duplicate: false, newRequest, requestId: request.id };
      });
    } catch (e) {
      // Meta reintenta webhooks: si el mensaje ya estaba guardado, se ignora.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return { duplicate: true, newRequest: false };
      }
      throw e;
    }
  }

  async acknowledge(to: string): Promise<void> {
    const text = this.config.get<string>(
      'AUTO_REPLY_TEXT',
      'Uno-Móvil: recibimos tu solicitud. En un momento te confirmamos el carro asignado.',
    );
    try {
      await this.messaging.sendText(to, text);
    } catch (e) {
      this.logger.error(`No se pudo enviar la confirmación a ${to}: ${(e as Error).message}`);
    }
  }
}

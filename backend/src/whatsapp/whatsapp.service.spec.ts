import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { WhatsappService } from './whatsapp.service';
import { PrismaService } from '../prisma/prisma.service';
import { MessagingProvider } from '../messaging/messaging-provider';

describe('WhatsappService', () => {
  const config = { get: (_k: string, d?: unknown) => d } as unknown as ConfigService;
  const messaging: jest.Mocked<MessagingProvider> = { sendText: jest.fn(), sendTemplate: jest.fn() };
  let prisma: any;
  let service: WhatsappService;

  beforeEach(() => {
    prisma = { outboundMessage: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), create: jest.fn() }, $transaction: jest.fn() };
    service = new WhatsappService(prisma as PrismaService, messaging, config);
  });

  describe('handleStatus', () => {
    it('solo avanza el estado: "leído" reemplaza enviado o entregado', async () => {
      await service.handleStatus({ waId: 'wamid.1', status: 'LEIDO', at: new Date(0) });
      const arg = prisma.outboundMessage.updateMany.mock.calls[0][0];
      expect(arg.where).toEqual({ waId: 'wamid.1', OR: [{ deliveryStatus: null }, { deliveryStatus: { in: ['ENVIADO', 'ENTREGADO'] } }] });
      expect(arg.data).toMatchObject({ deliveryStatus: 'LEIDO', deliveryStatusAt: new Date(0) });
    });

    it('"enviado" repetido o tardío no pisa un estado posterior', async () => {
      await service.handleStatus({ waId: 'wamid.1', status: 'ENVIADO' });
      expect(prisma.outboundMessage.updateMany.mock.calls[0][0].where.OR[1]).toEqual({ deliveryStatus: { in: [] } });
    });

    it('guarda el código de error de un fallo', async () => {
      await service.handleStatus({ waId: 'wamid.1', status: 'FALLIDO', errorCode: 131047 });
      expect(prisma.outboundMessage.updateMany.mock.calls[0][0].data).toMatchObject({ deliveryStatus: 'FALLIDO', errorCode: 131047 });
    });

    it('no deja el celular del destinatario en el registro de un fallo', async () => {
      const warn = jest.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);
      await service.handleStatus({ waId: 'wamid.1', status: 'FALLIDO', errorCode: 131026, errorTitle: 'Número 573001234567 no tiene WhatsApp' });
      expect(warn).toHaveBeenCalledWith('Mensaje wamid.1 no entregado: 131026 Número *** no tiene WhatsApp');
    });

    it('un estado de un mensaje desconocido no falla', async () => {
      prisma.outboundMessage.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.handleStatus({ waId: 'otro', status: 'ENTREGADO' })).resolves.toEqual({ updated: false });
    });
  });

  it('un mensaje repetido por Meta se marca como duplicado sin crear otra solicitud', async () => {
    prisma.$transaction.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }));
    await expect(
      service.handle({ waId: 'wamid.A', from: '573001112233', type: 'text', text: 'hola', raw: {} }),
    ).resolves.toEqual({ duplicate: true, newRequest: false });
  });

  it('la confirmación guarda el id de Meta y el estado inicial; un fallo no lanza ni registra el número', async () => {
    messaging.sendText.mockResolvedValueOnce({ id: 'wamid.OUT' });
    await service.acknowledge('573001112233', 'cli-1', 'req-1');
    expect(prisma.outboundMessage.create.mock.calls[0][0].data).toMatchObject({ waId: 'wamid.OUT', clientId: 'cli-1', deliveryStatus: 'ENVIADO' });

    const errorSpy = jest.spyOn((service as any).logger, 'error').mockImplementation(() => undefined);
    messaging.sendText.mockRejectedValueOnce(new Error('caído'));
    await expect(service.acknowledge('573001112233', 'cli-1')).resolves.toBeUndefined();
    expect(String(errorSpy.mock.calls[0][0])).not.toContain('573001112233');
  });
});

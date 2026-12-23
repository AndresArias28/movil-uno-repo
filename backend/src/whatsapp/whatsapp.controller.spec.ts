import { ForbiddenException, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'crypto';
import { WhatsappController } from './whatsapp.controller';
import { WhatsappLines } from './whatsapp-lines';

const SECRET = 'secreto';
const PHONE = '573001112233';

describe('WhatsappController', () => {
  const env: Record<string, string> = { WHATSAPP_APP_SECRET: SECRET, WHATSAPP_VERIFY_TOKEN: 'verif', WHATSAPP_LINES: '111:Principal,222:Domicilios' };
  const config = { get: (k: string) => env[k] } as unknown as ConfigService;
  let service: any;
  let requests: any;
  let controller: WhatsappController;
  let logs: string[];

  beforeEach(() => {
    service = {
      handle: jest.fn().mockResolvedValueOnce({ duplicate: false, newRequest: true, requestId: 'r1', clientId: 'c1' })
        .mockResolvedValue({ duplicate: true, newRequest: false }),
      handleEcho: jest.fn(),
      handleStatus: jest.fn().mockResolvedValue({ updated: true }),
      acknowledge: jest.fn().mockResolvedValue(undefined),
    };
    requests = { notifyChanged: jest.fn().mockResolvedValue({}) };
    controller = new WhatsappController(service, requests, config, new WhatsappLines(config));
    logs = [];
    jest.spyOn(Logger.prototype, 'log').mockImplementation((m) => void logs.push(String(m)));
  });
  afterEach(() => jest.restoreAllMocks());

  const signed = (body: unknown) => {
    const raw = Buffer.from(JSON.stringify(body));
    return { req: { rawBody: raw } as any, sig: 'sha256=' + createHmac('sha256', SECRET).update(raw).digest('hex'), body };
  };
  const message = {
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: '222' },
      contacts: [{ wa_id: PHONE, profile: { name: 'Ana' } }],
      messages: [{ id: 'wamid.A', from: PHONE, type: 'text', text: { body: 'Un carro' } }],
    } }] }],
  };

  it('responde el reto de verificación solo con el token correcto', () => {
    expect(controller.verify('subscribe', 'verif', '42')).toBe('42');
    expect(() => controller.verify('subscribe', 'otro', '42')).toThrow(ForbiddenException);
    env.WHATSAPP_VERIFY_TOKEN = '';
    expect(() => controller.verify('subscribe', '', '42')).toThrow(ForbiddenException);
    env.WHATSAPP_VERIFY_TOKEN = 'verif';
  });

  it('rechaza firmas inválidas sin procesar nada', async () => {
    const { req, body } = signed(message);
    await expect(controller.receive(req, 'sha256=00', body)).rejects.toThrow(UnauthorizedException);
    expect(service.handle).not.toHaveBeenCalled();
  });

  it('un reintento del mismo mensaje no notifica ni confirma dos veces', async () => {
    const { req, sig, body } = signed(message);
    await controller.receive(req, sig, body);
    await controller.receive(req, sig, body);
    expect(service.handle).toHaveBeenCalledTimes(2);
    expect(requests.notifyChanged).toHaveBeenCalledTimes(1);
    expect(service.acknowledge).toHaveBeenCalledTimes(1);
  });

  it('el acuse sale por la línea a la que escribió el cliente', async () => {
    const { req, sig, body } = signed(message);
    await controller.receive(req, sig, body);
    expect(service.acknowledge).toHaveBeenCalledWith(PHONE, 'c1', 'r1', '222');
  });

  it('descarta y registra lo que llega a una línea sin configurar, respondiendo 200 a Meta', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const other = JSON.parse(JSON.stringify(message).replace('"222"', '"999"'));
    const { req, sig, body } = signed(other);
    await expect(controller.receive(req, sig, body)).resolves.toEqual({ ok: true });
    expect(service.handle).not.toHaveBeenCalled();
    expect(error.mock.calls[0][0]).toContain('999');
    expect(error.mock.calls[0][0]).not.toContain(PHONE);
  });

  it('procesa los estados de entrega', async () => {
    const { req, sig, body } = signed({
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'messages', value: { statuses: [{ id: 'wamid.O', status: 'delivered', recipient_id: PHONE }] } }] }],
    });
    await controller.receive(req, sig, body);
    expect(service.handleStatus).toHaveBeenCalledWith(expect.objectContaining({ waId: 'wamid.O', status: 'ENTREGADO' }));
  });

  it('los registros no incluyen el número del cliente', async () => {
    const { req, sig, body } = signed(message);
    await controller.receive(req, sig, body);
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.join('\n')).not.toContain(PHONE);
  });
});

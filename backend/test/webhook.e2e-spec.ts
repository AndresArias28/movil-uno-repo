import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { createHmac } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { MESSAGING_PROVIDER } from '../src/messaging/messaging-provider';

// Requiere DATABASE_URL apuntando a una base de pruebas vacía con las migraciones aplicadas.
describe('Webhook de WhatsApp (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const sent: string[] = [];
  const sentFrom: (string | undefined)[] = [];
  const SECRET = 'secreto-prueba';
  const phone = '573009998877';

  beforeAll(async () => {
    process.env.WHATSAPP_APP_SECRET = SECRET;
    process.env.JWT_SECRET = 'solo-pruebas-no-usar-en-produccion';
    process.env.WHATSAPP_VERIFY_TOKEN = 'verif';
    process.env.WHATSAPP_LINES = '111:Principal,222:Domicilios';
    process.env.JWT_SECRET = 'jwt-prueba';
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MESSAGING_PROVIDER)
      .useValue({ sendText: async (to: string, _body: string, from?: string) => (sent.push(to), sentFrom.push(from), { id: `wamid.out.${sent.length}` }) })
      .compile();
    app = mod.createNestApplication({ rawBody: true });
    await app.init();
    prisma = app.get(PrismaService);
    await prisma.outboundMessage.deleteMany();
    await prisma.inboundMessage.deleteMany();
    await prisma.serviceRequest.deleteMany();
    await prisma.client.deleteMany();
  });
  afterAll(() => app.close());

  const post = (msg: any, line = '222') =>
    postChange({ field: 'messages', value: { metadata: { phone_number_id: line }, contacts: [{ wa_id: phone, profile: { name: 'Ana' } }], messages: [msg] } });
  const postChange = (change: any) => {
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [change] }] });
    const sig = 'sha256=' + createHmac('sha256', SECRET).update(body).digest('hex');
    return request(app.getHttpServer()).post('/webhook/whatsapp').set('Content-Type', 'application/json').set('X-Hub-Signature-256', sig).send(body);
  };

  it('responde al reto de verificación de Meta', async () => {
    await request(app.getHttpServer()).get('/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=verif&hub.challenge=123').expect(200, '123');
    await request(app.getHttpServer()).get('/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=mal&hub.challenge=123').expect(403);
  });

  it('rechaza peticiones sin firma válida', async () => {
    await request(app.getHttpServer()).post('/webhook/whatsapp').send({ object: 'whatsapp_business_account' }).expect(401);
  });

  it('guarda cliente, solicitud y mensajes, sin duplicar reintentos', async () => {
    await post({ id: 'wamid.A', from: phone, type: 'text', text: { body: 'Un carro por favor' } }).expect(200);
    await post({ id: 'wamid.A', from: phone, type: 'text', text: { body: 'Un carro por favor' } }).expect(200); // reintento de Meta
    await post({ id: 'wamid.B', from: phone, type: 'location', location: { latitude: 2.44, longitude: -76.61, name: 'Parque Caldas' } }).expect(200);

    const client = await prisma.client.findUniqueOrThrow({ where: { phone }, include: { requests: true, messages: true } });
    expect(client.profileName).toBe('Ana');
    expect(client.messages).toHaveLength(2);
    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]).toMatchObject({ status: 'PUBLICADA', phoneNumberId: '222', latitude: 2.44, address: 'Parque Caldas' });
    await new Promise((r) => setTimeout(r, 50));
    expect(sent).toEqual([phone]); // una sola confirmación por solicitud
    expect(sentFrom).toEqual(['222']); // por la línea a la que escribió
  });

  it('no guarda lo que llega a una línea sin configurar', async () => {
    await post({ id: 'wamid.Z', from: phone, type: 'text', text: { body: 'Hola' } }, '999').expect(200);
    expect(await prisma.inboundMessage.count({ where: { waId: 'wamid.Z' } })).toBe(0);
  });

  it('guarda la respuesta enviada desde el celular y marca la solicitud', async () => {
    const echo = { id: 'wamid.ECO1', from: '573110000000', to: phone, type: 'text', timestamp: '1764590100', text: { body: 'Ya va el carro' } };
    await postChange({ field: 'smb_message_echoes', value: { message_echoes: [echo] } }).expect(200);
    await postChange({ field: 'smb_message_echoes', value: { message_echoes: [echo] } }).expect(200); // reintento

    const client = await prisma.client.findUniqueOrThrow({ where: { phone }, include: { requests: true, outbound: true } });
    expect(client.requests[0].answeredFromPhoneAt).not.toBeNull();
    const sources = client.outbound.map((o) => `${o.source}:${o.text}`).sort();
    expect(sources).toEqual(['CELULAR:Ya va el carro', expect.stringMatching(/^SISTEMA:Uno-Móvil/)]);
  });

  it('actualiza el estado de entrega de la confirmación sin retroceder', async () => {
    const status = (st: string) => postChange({ field: 'messages', value: { statuses: [{ id: 'wamid.out.1', status: st, timestamp: '1764590300', recipient_id: phone }] } });
    await status('delivered').expect(200);
    await status('read').expect(200);
    await status('delivered').expect(200); // llega tarde o repetido
    const out = await prisma.outboundMessage.findUniqueOrThrow({ where: { waId: 'wamid.out.1' } });
    expect(out.deliveryStatus).toBe('LEIDO');
  });

  describe('un solo servicio por cliente', () => {
    let n = 0;
    const write = (from: string) => post({ id: `wamid.S${++n}`, from, type: 'text', text: { body: 'Hola' } }).expect(200);
    const requestsOf = (from: string) =>
      prisma.serviceRequest.findMany({ where: { client: { phone: from } }, include: { messages: true }, orderBy: { createdAt: 'asc' } });
    /** Corre hacia atrás todas las horas de la solicitud, como si hubiera pasado ese tiempo. */
    const age = async (id: string, hours: number) => {
      const at = new Date(Date.now() - hours * 3_600_000);
      await prisma.inboundMessage.updateMany({ where: { requestId: id }, data: { receivedAt: at } });
      await prisma.outboundMessage.updateMany({ where: { requestId: id }, data: { sentAt: at } });
      await prisma.serviceRequest.update({ where: { id }, data: { createdAt: at, updatedAt: at } });
    };
    const settle = () => new Promise((r) => setTimeout(r, 50)); // el acuse automático se guarda aparte

    it.each(['PUBLICADA', 'ASIGNADA', 'EN_CURSO'] as const)('con el servicio %s, un mensaje horas después sigue en el mismo chat', async (status) => {
      const from = `57300111000${['PUBLICADA', 'ASIGNADA', 'EN_CURSO'].indexOf(status)}`;
      await write(from);
      await settle();
      const [first] = await requestsOf(from);
      await prisma.serviceRequest.update({ where: { id: first.id }, data: { status } });
      await age(first.id, 3);
      const before = sent.length;
      await write(from);
      await settle();
      const all = await requestsOf(from);
      expect(all).toHaveLength(1);
      expect(all[0].messages).toHaveLength(2);
      expect(sent).toHaveLength(before); // tampoco repite el acuse
    });

    it('cada mensaje renueva el plazo aunque la solicitud sea vieja', async () => {
      const from = '573001110010';
      await write(from);
      await settle();
      const [first] = await requestsOf(from);
      await age(first.id, 20);
      await prisma.inboundMessage.updateMany({ where: { requestId: first.id }, data: { receivedAt: new Date(Date.now() - 3_600_000) } });
      await write(from);
      expect(await requestsOf(from)).toHaveLength(1);
    });

    it.each(['FINALIZADA', 'CANCELADA'] as const)('con el servicio %s, el mensaje abre otro', async (status) => {
      const from = status === 'FINALIZADA' ? '573001110020' : '573001110021';
      await write(from);
      const [first] = await requestsOf(from);
      await prisma.serviceRequest.update({ where: { id: first.id }, data: { status } });
      await write(from);
      expect(await requestsOf(from)).toHaveLength(2);
    });

    it('un servicio olvidado desde otro día no absorbe el pedido nuevo', async () => {
      const from = '573001110030';
      await write(from);
      await settle();
      const [first] = await requestsOf(from);
      await age(first.id, 13);
      await write(from);
      expect(await requestsOf(from)).toHaveLength(2);
    });

    it('varios mensajes a la vez de un cliente nuevo crean un solo servicio', async () => {
      const from = '573001110040';
      await Promise.all([write(from), write(from), write(from), write(from)]);
      const all = await requestsOf(from);
      expect(all).toHaveLength(1);
      expect(all[0].messages).toHaveLength(4);
    });
  });
});

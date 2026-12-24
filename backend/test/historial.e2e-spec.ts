import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { MESSAGING_PROVIDER } from '../src/messaging/messaging-provider';
import { RequestsService } from '../src/requests/requests.service';
import { WhatsappService } from '../src/whatsapp/whatsapp.service';

// Requiere DATABASE_URL apuntando a una base de pruebas con las migraciones aplicadas.
describe('Historial de cambios de estado (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: { id: string; token: string };
  let driver: { id: string; token: string };
  let n = 0;

  beforeAll(async () => {
    Object.assign(process.env, { JWT_SECRET: 'jwt-prueba', ADMIN_PHONE: '3001112222', ADMIN_PIN: '4321' });
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MESSAGING_PROVIDER)
      .useValue({ sendText: async () => null, getMedia: async () => null })
      .compile();
    prisma = mod.get(PrismaService);
    await prisma.outboundMessage.deleteMany();
    await prisma.inboundMessage.deleteMany();
    await prisma.serviceRequest.deleteMany();
    await prisma.client.deleteMany();
    await prisma.user.deleteMany();
    app = mod.createNestApplication({ rawBody: true });
    await app.listen(0);

    const login = async (phone: string, pin: string) => {
      const { body } = await request(app.getHttpServer()).post('/auth/login').send({ phone, pin }).expect(200);
      return { id: body.user.id as string, token: body.token as string };
    };
    admin = await login('3001112222', '4321');
    await request(app.getHttpServer())
      .post('/drivers')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ phone: '3005556666', name: 'Pedro', pin: '1111' })
      .expect(201);
    driver = await login('3005556666', '1111');
  });
  afterAll(() => app.close());

  const post = (who: { token: string }, path: string, body: object = {}) =>
    request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${who.token}`).send(body);
  const cancel = (id: string) =>
    request(app.getHttpServer()).patch(`/requests/${id}`).set('Authorization', `Bearer ${admin.token}`).send({ status: 'CANCELADA' });
  /** Solicitud nueva de un cliente distinto cada vez. */
  const create = async () => {
    const waId = `wamid.H${++n}`;
    const { requestId } = await app.get(WhatsappService).handle({ waId, from: `5730022200${10 + n}`, type: 'text', text: 'Un carro', raw: {} });
    return requestId!;
  };
  const assigned = async () => {
    const id = await create();
    await post(driver, `/requests/${id}/interest`).expect(201);
    await post(admin, `/requests/${id}/assign`, { driverId: driver.id }).expect(201);
    return id;
  };
  const history = async (id: string) =>
    (await prisma.requestStatusChange.findMany({ where: { requestId: id }, orderBy: { at: 'asc' } })).map((c) => [c.fromStatus, c.toStatus, c.userId]);

  it('guarda cada cambio del viaje con su fecha y su responsable', async () => {
    const start = Date.now();
    const id = await assigned();
    await post(driver, `/requests/${id}/start`).expect(201);
    await post(driver, `/requests/${id}/finish`).expect(201);
    expect(await history(id)).toEqual([
      [null, 'PUBLICADA', null], // el cliente, por WhatsApp
      ['PUBLICADA', 'ASIGNADA', admin.id],
      ['ASIGNADA', 'EN_CURSO', driver.id],
      ['EN_CURSO', 'FINALIZADA', driver.id],
    ]);
    for (const { at } of await prisma.requestStatusChange.findMany({ where: { requestId: id } })) {
      expect(at.getTime()).toBeGreaterThanOrEqual(start - 1000);
      expect(at.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    }
  });

  it('cancelar queda una sola vez, aunque se repita', async () => {
    const id = await create();
    await cancel(id).expect(200);
    await cancel(id).expect(200);
    expect(await history(id)).toEqual([
      [null, 'PUBLICADA', null],
      ['PUBLICADA', 'CANCELADA', admin.id],
    ]);
  });

  it('un cambio rechazado no deja rastro, y un servicio finalizado no se cancela', async () => {
    const id = await assigned();
    await post(driver, `/requests/${id}/finish`).expect(409); // no ha arrancado
    await post(admin, `/requests/${id}/assign`, { driverId: driver.id }).expect(409);
    expect(await history(id)).toHaveLength(2);
    await post(driver, `/requests/${id}/start`).expect(201);
    await post(driver, `/requests/${id}/finish`).expect(201);
    await cancel(id).expect(409);
    expect(await history(id)).toHaveLength(4);
    expect((await prisma.serviceRequest.findUniqueOrThrow({ where: { id } })).status).toBe('FINALIZADA');
  });

  it('si no se puede guardar el historial, el estado tampoco cambia', async () => {
    const id = await create();
    const ghost = '00000000-0000-0000-0000-000000000000';
    await expect(app.get(RequestsService).update(id, { status: 'CANCELADA' }, ghost)).rejects.toThrow();
    expect((await prisma.serviceRequest.findUniqueOrThrow({ where: { id } })).status).toBe('PUBLICADA');
  });

  it('arrancar, terminar y cancelar a la vez deja una secuencia sin saltos que acaba en el estado real', async () => {
    for (let i = 0; i < 15; i++) {
      const id = await assigned();
      await Promise.all([post(driver, `/requests/${id}/start`), cancel(id), cancel(id), post(driver, `/requests/${id}/finish`)]);
      const rows = await history(id);
      rows.slice(1).forEach(([from], k) => expect(from).toBe(rows[k][1]));
      const { status } = await prisma.serviceRequest.findUniqueOrThrow({ where: { id } });
      expect(rows[rows.length - 1][1]).toBe(status);
      expect(rows.filter(([, to]) => to === 'CANCELADA').length).toBeLessThanOrEqual(1);
    }
  });
});

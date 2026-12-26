import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { MESSAGING_PROVIDER } from '../src/messaging/messaging-provider';
import { WhatsappService } from '../src/whatsapp/whatsapp.service';

// Requiere DATABASE_URL apuntando a una base de pruebas con las migraciones aplicadas.
describe('Eliminación de datos personales (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: { id: string; token: string };
  let driver: { id: string; token: string };
  let n = 0;

  const http = (who: { token: string }, method: 'get' | 'post' | 'patch' | 'delete', path: string, body?: object) =>
    request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${who.token}`).send(body);
  const login = async (phone: string, pin: string) => {
    const { body } = await request(app.getHttpServer()).post('/auth/login').send({ phone, pin }).expect(200);
    return { id: body.user.id as string, token: body.token as string };
  };
  const writes = async (from: string) => {
    const r = await app.get(WhatsappService).handle({
      waId: `wamid.E${++n}`, from, profileName: 'Carmen', type: 'location', text: 'Calle 5', latitude: 2.44, longitude: -76.6, raw: { from },
    });
    return { requestId: r.requestId!, clientId: r.clientId! };
  };
  const assign = async (requestId: string) => {
    await http(driver, 'post', `/requests/${requestId}/interest`).expect(201);
    await http(admin, 'post', `/requests/${requestId}/assign`, { driverId: driver.id }).expect(201);
  };
  const finish = async (requestId: string) => {
    await http(driver, 'post', `/requests/${requestId}/start`).expect(201);
    await http(driver, 'post', `/requests/${requestId}/finish`).expect(201);
  };
  /** Todo lo guardado, para buscar rastros de un dato en cualquier tabla. */
  const everything = async () =>
    JSON.stringify([
      await prisma.client.findMany(), await prisma.serviceRequest.findMany(), await prisma.inboundMessage.findMany(),
      await prisma.outboundMessage.findMany(), await prisma.user.findMany(), await prisma.driverPayment.findMany(),
      await prisma.requestInterest.findMany(), await prisma.requestStatusChange.findMany(),
    ]);

  beforeAll(async () => {
    Object.assign(process.env, { JWT_SECRET: 'jwt-prueba', ADMIN_PHONE: '3001112222', ADMIN_PIN: '4321' });
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MESSAGING_PROVIDER)
      .useValue({ sendText: async () => ({ id: `wamid.S${++n}` }), getMedia: async () => null })
      .compile();
    prisma = mod.get(PrismaService);
    await prisma.outboundMessage.deleteMany();
    await prisma.inboundMessage.deleteMany();
    await prisma.serviceRequest.deleteMany();
    await prisma.client.deleteMany();
    await prisma.driverPayment.deleteMany();
    await prisma.user.deleteMany();
    app = mod.createNestApplication({ rawBody: true });
    await app.listen(0);
    admin = await login('3001112222', '4321');
    await http(admin, 'post', '/drivers', { phone: '3005556666', name: 'Pedro Ruiz', pin: '1111', plate: 'XYZ987', carColor: 'gris', monthlyFee: 50000, dueDay: 5 }).expect(201);
    driver = await login('3005556666', '1111');
  });
  afterAll(async () => {
    await prisma.driverPayment.deleteMany(); // las otras suites borran los usuarios sin borrar antes los pagos
    await app.close();
  });

  it('un conductor no puede buscar ni eliminar datos', async () => {
    const { clientId, requestId } = await writes('573007770001');
    await http(driver, 'post', '/clients/search', { phone: '3007770001' }).expect(403);
    await http(driver, 'delete', `/clients/${clientId}`).expect(403);
    await http(driver, 'delete', `/admins/${admin.id}`).expect(403);
    await http(admin, 'patch', `/requests/${requestId}`, { status: 'CANCELADA' }).expect(200);
  });

  it('elimina todo lo del cliente, sin tocar lo de los demás', async () => {
    const other = await writes('573007770009');
    const { requestId, clientId } = await writes('573007770002');
    await assign(requestId);
    await http(admin, 'delete', `/clients/${clientId}`).expect(409); // viaje en curso
    await finish(requestId);

    const found = await http(admin, 'post', '/clients/search', { phone: '300 777 0002' }).expect(200);
    expect(found.body).toMatchObject({ id: clientId, name: 'Carmen', totalRequests: 1 });
    await http(admin, 'delete', `/clients/${clientId}`).expect(200);

    const left = await everything();
    for (const trace of ['3007770002', clientId, requestId]) expect(left).not.toContain(trace);
    expect(left).toContain(other.clientId);
    expect(await prisma.inboundMessage.count({ where: { clientId: other.clientId } })).toBe(1);
    await http(admin, 'delete', `/clients/${clientId}`).expect(404);
    await http(admin, 'post', '/clients/search', { phone: '3007770002' }).expect(404);

    // Si vuelve a pedir un servicio, empieza de cero.
    const again = await writes('573007770002');
    expect(again.clientId).not.toBe(clientId);
    await http(admin, 'patch', `/requests/${again.requestId}`, { status: 'CANCELADA' }).expect(200);
  });

  it('un mensaje que llega durante el borrado no se pierde ni queda a medias', async () => {
    for (let i = 0; i < 10; i++) {
      const phone = `5730088800${10 + i}`;
      const { clientId, requestId } = await writes(phone);
      await http(admin, 'patch', `/requests/${requestId}`, { status: 'CANCELADA' }).expect(200);
      const [deleted, message] = await Promise.allSettled([http(admin, 'delete', `/clients/${clientId}`), writes(phone)]);
      const status = deleted.status === 'fulfilled' ? deleted.value.status : 0;
      expect([200, 409]).toContain(status);
      // Si chocó, el webhook falla y Meta lo reintenta.
      if (message.status === 'rejected') await writes(phone);
      const client = await prisma.client.findUniqueOrThrow({ where: { phone }, include: { messages: true } });
      expect(client.messages.length).toBeGreaterThan(0);
      if (status === 200) expect(client.id).not.toBe(clientId);
    }
  });

  it('elimina los datos del conductor y conserva el servicio y el pago sin su nombre', async () => {
    const { requestId } = await writes('573007770003');
    await assign(requestId);
    await http(admin, 'delete', `/drivers/${driver.id}`).expect(409); // tiene un viaje
    await finish(requestId);
    const period = new Date().toISOString().slice(0, 7);
    await http(admin, 'post', `/drivers/${driver.id}/payments`, { period, amount: 50000, note: 'Pagó la esposa de Pedro' }).expect(201);
    expect(await everything()).toContain('Teléfono: 3005556666');

    await http(admin, 'delete', `/drivers/${driver.id}`).expect(200);
    const left = await everything();
    for (const trace of ['3005556666', 'Pedro', 'XYZ987']) expect(left).not.toContain(trace);
    expect(await prisma.driverPayment.findFirst({ where: { driverId: driver.id } })).toMatchObject({ amount: 50000, note: null });
    expect((await prisma.serviceRequest.findUniqueOrThrow({ where: { id: requestId } })).status).toBe('FINALIZADA');

    await http(driver, 'get', '/requests/open').expect(401); // su sesión se cerró
    expect((await http(admin, 'get', '/drivers').expect(200)).body).toEqual([]);
    await http(admin, 'patch', `/drivers/${driver.id}`, { active: true }).expect(404);
    await http(admin, 'delete', `/drivers/${driver.id}`).expect(404);
    await http(admin, 'post', '/drivers', { phone: '3005556666', name: 'Otro', pin: '1111', plate: 'XYZ987' }).expect(201); // el celular y la placa quedan libres
  });

  it('protege la cuenta propia y la principal, y elimina a otro administrador', async () => {
    await http(admin, 'delete', `/admins/${admin.id}`).expect(409);
    const { body } = await http(admin, 'post', '/admins', { phone: '3004443333', name: 'Marta', pin: '2468' }).expect(201);
    const marta = await login('3004443333', '2468');
    await http(marta, 'delete', `/admins/${admin.id}`).expect(409); // la del .env: se volvería a crear
    await http(admin, 'delete', `/drivers/${body.id}`).expect(404); // no es conductor
    await http(admin, 'delete', `/admins/${body.id}`).expect(200);
    await http(marta, 'get', '/requests').expect(401);
    expect((await http(admin, 'get', '/admins').expect(200)).body).toHaveLength(1);
  });
});

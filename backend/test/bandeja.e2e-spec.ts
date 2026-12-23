import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { io, Socket } from 'socket.io-client';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { MESSAGING_PROVIDER } from '../src/messaging/messaging-provider';

// Requiere DATABASE_URL apuntando a una base de pruebas con las migraciones aplicadas.
describe('Login y bandeja de la administradora (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let url: string;
  let token: string;

  beforeAll(async () => {
    Object.assign(process.env, {
      JWT_SECRET: 'jwt-prueba',
      ADMIN_PHONE: '3001112222',
      ADMIN_PIN: '4321',
      ENABLE_SIMULATOR: 'true',
    });
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MESSAGING_PROVIDER)
      .useValue({ sendText: async () => null })
      .compile();
    prisma = mod.get(PrismaService);
    await prisma.outboundMessage.deleteMany();
    await prisma.inboundMessage.deleteMany();
    await prisma.serviceRequest.deleteMany();
    await prisma.client.deleteMany();
    await prisma.user.deleteMany();
    app = mod.createNestApplication({ rawBody: true });
    await app.listen(0);
    url = await app.getUrl();
  });
  afterAll(() => app.close());

  it('crea la administradora desde el .env y solo entra con el PIN correcto', async () => {
    await request(url).post('/auth/login').send({ phone: '3001112222', pin: '0000' }).expect(401);
    const res = await request(url).post('/auth/login').send({ phone: '3001112222', pin: '4321' }).expect(200);
    expect(res.body.user.role).toBe('ADMIN');
    token = res.body.token;
  });

  it('protege la bandeja', async () => {
    await request(url).get('/requests').expect(401);
  });

  it('una solicitud simulada llega en tiempo real y se puede corregir y cancelar', async () => {
    const socket: Socket = io(url, { auth: { token }, transports: ['websocket'] });
    await new Promise<void>((resolve) => socket.on('connect', () => resolve()));
    const created = new Promise<any>((resolve) => socket.on('request.created', resolve));

    await request(url)
      .post('/dev/simulate-message')
      .set('Authorization', `Bearer ${token}`)
      .send({ phone: '573005556677', name: 'Luis', text: 'Un carro a la Esmeralda' })
      .expect(201);
    const pushed = await created;
    expect(pushed).toMatchObject({ status: 'PUBLICADA', client: { phone: '573005556677', name: 'Luis', totalRequests: 1 } });

    const list = await request(url).get('/requests').set('Authorization', `Bearer ${token}`).expect(200);
    expect(list.body.map((r: any) => r.id)).toEqual([pushed.id]);

    const detail = await request(url).get(`/requests/${pushed.id}`).set('Authorization', `Bearer ${token}`).expect(200);
    expect(detail.body.conversation).toEqual([expect.objectContaining({ direction: 'IN', text: 'Un carro a la Esmeralda' })]);

    const updated = new Promise<any>((resolve) => socket.on('request.updated', resolve));
    await request(url)
      .patch(`/requests/${pushed.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ address: 'Calle 5 # 10-20, La Esmeralda', status: 'CANCELADA' })
      .expect(200);
    expect(await updated).toMatchObject({ status: 'CANCELADA', address: 'Calle 5 # 10-20, La Esmeralda' });

    const open = await request(url).get('/requests').set('Authorization', `Bearer ${token}`).expect(200);
    expect(open.body).toEqual([]);
    socket.close();
  });

  it('un administrador crea otro, que entra con su PIN y tiene los mismos permisos', async () => {
    const as = (t: string) => ({ Authorization: `Bearer ${t}` });
    const login = (phone: string, pin: string) => request(url).post('/auth/login').send({ phone, pin });
    const data = { phone: '3003334444', name: ' Marta ', pin: '2468' };

    await request(url).post('/admins').send(data).expect(401);
    await request(url).post('/admins').set(as(token)).send({ ...data, pin: '12' }).expect(400);
    const created = await request(url).post('/admins').set(as(token)).send(data).expect(201);
    expect(created.body).toEqual({ id: expect.any(String), name: 'Marta', phone: '3003334444' });
    const again = await request(url).post('/admins').set(as(token)).send(data).expect(409);
    expect(again.body.message).toBe('Ese celular ya está registrado');

    const marta = (await login('3003334444', '2468').expect(200)).body;
    expect(marta.user.role).toBe('ADMIN');
    const list = await request(url).get('/admins').set(as(marta.token)).expect(200);
    expect(list.body).toHaveLength(2);
    expect(JSON.stringify(list.body)).not.toContain('pinHash');

    await request(url).patch(`/admins/${created.body.id}`).set(as(token)).send({ pin: '1357' }).expect(200);
    await login('3003334444', '2468').expect(401);
    await login('3003334444', '1357').expect(200);
  });

  it('un conductor no puede ver, crear ni modificar administradores, ni se edita por esa ruta', async () => {
    const admin = { Authorization: `Bearer ${token}` };
    const driver = await request(url).post('/drivers').set(admin).send({ phone: '3005556666', name: 'Pedro', pin: '1111' }).expect(201);
    const res = await request(url).post('/auth/login').send({ phone: '3005556666', pin: '1111' }).expect(200);
    const auth = { Authorization: `Bearer ${res.body.token}` };
    await request(url).get('/admins').set(auth).expect(403);
    await request(url).post('/admins').set(auth).send({ phone: '3007778888', name: 'X', pin: '1234' }).expect(403);
    await request(url).patch(`/admins/${driver.body.id}`).set(auth).send({ pin: '1234' }).expect(403);
    await request(url).patch(`/admins/${driver.body.id}`).set(admin).send({ pin: '1234' }).expect(404);
  });

  it('rechaza el WebSocket sin token', async () => {
    const socket = io(url, { transports: ['websocket'], reconnection: false });
    await new Promise<void>((resolve) => socket.on('disconnect', () => resolve()));
    socket.close();
  });
});

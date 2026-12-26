import { RequestsService } from './requests.service';

describe('asignación', () => {
  const ana = { id: 'a', name: 'Ana', phone: '3001234567', plate: 'ABC123', carColor: 'blanco', active: true };
  const beto = { id: 'b', name: 'Beto', phone: '3007654321', plate: null, carColor: null, active: true };
  const open = {
    id: 'r',
    clientId: 'c',
    status: 'PUBLICADA',
    assignedDriverId: null,
    interests: [
      { driverId: 'a', driver: ana },
      { driverId: 'b', driver: beto },
    ],
  };

  const tx = { serviceRequest: { findUnique: jest.fn(), updateMany: jest.fn() }, requestStatusChange: { create: jest.fn() } };
  const prisma = {
    $transaction: jest.fn((fn: any) => fn(tx)),
    serviceRequest: { findUnique: jest.fn() },
  };
  const realtime = { toAdmins: jest.fn(), toDrivers: jest.fn(), toUser: jest.fn() };
  const whatsapp = { sendToClient: jest.fn().mockResolvedValue(undefined) };
  const lines = { labelFor: (id?: string | null) => (id === '222' ? 'Domicilios' : null) };
  const service = new RequestsService(prisma as any, realtime as any, whatsapp as any, lines as any);

  beforeEach(() => {
    jest.clearAllMocks();
    tx.serviceRequest.findUnique.mockResolvedValue(open);
    tx.serviceRequest.updateMany.mockResolvedValue({ count: 1 });
    // Lo que notifyChanged vuelve a leer para armar el resumen.
    prisma.serviceRequest.findUnique.mockResolvedValue({
      ...open,
      status: 'ASIGNADA',
      phoneNumberId: '222',
      assignedDriverId: 'a',
      assignedAt: new Date(),
      assignedDriver: ana,
      client: { id: 'c', phone: '573001112233', profileName: 'Cliente', _count: { requests: 1 } },
      messages: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  it('asigna al elegido, le avisa y le cierra el viaje a los demás', async () => {
    await service.assign('r', 'a', 'admin');
    expect(tx.serviceRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'ASIGNADA', assignedDriverId: 'a' }) }),
    );
    expect(realtime.toUser).toHaveBeenCalledWith('a', 'request.assigned', expect.anything());
    expect(realtime.toUser).toHaveBeenCalledWith('b', 'request.taken', { id: 'r' });
    expect(whatsapp.sendToClient).toHaveBeenCalledWith('c', 'r', expect.stringContaining('Ana'));
    expect(whatsapp.sendToClient).toHaveBeenCalledWith('c', 'r', expect.stringContaining('ABC123'));
  });

  it('el resumen dice por qué línea escribió el cliente', async () => {
    await expect(service.summary('r')).resolves.toMatchObject({ line: 'Domicilios' });
  });

  it('da 409 si ya estaba asignada', async () => {
    tx.serviceRequest.findUnique.mockResolvedValue({ ...open, status: 'ASIGNADA', assignedDriverId: 'b' });
    await expect(service.assign('r', 'a', 'admin')).rejects.toMatchObject({ status: 409 });
    expect(whatsapp.sendToClient).not.toHaveBeenCalled();
  });

  it('da 409 si otro ganó la carrera dentro de la transacción', async () => {
    tx.serviceRequest.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.assign('r', 'a', 'admin')).rejects.toMatchObject({ status: 409 });
    expect(tx.requestStatusChange.create).not.toHaveBeenCalled();
  });

  it('da 400 si el conductor no se reportó', async () => {
    await expect(service.assign('r', 'z', 'admin')).rejects.toMatchObject({ status: 400 });
  });

  it('da 400 si el conductor está inactivo', async () => {
    tx.serviceRequest.findUnique.mockResolvedValue({ ...open, interests: [{ driverId: 'a', driver: { ...ana, active: false } }] });
    await expect(service.assign('r', 'a', 'admin')).rejects.toMatchObject({ status: 400 });
  });
});

describe('notas de voz y fotos', () => {
  const findFirst = jest.fn();
  const getMedia = jest.fn();
  const service = new RequestsService({ inboundMessage: { findFirst } } as any, {} as any, { getMedia } as any, {} as any);
  const voice = { type: 'audio', raw: { audio: { id: '987' } }, receivedAt: new Date() };

  beforeEach(() => {
    jest.resetAllMocks();
    findFirst.mockResolvedValue(voice);
  });

  it('entrega el archivo, buscando el mensaje dentro de su solicitud', async () => {
    const file = { data: Buffer.from('ogg'), mimeType: 'audio/ogg' };
    getMedia.mockResolvedValue(file);
    await expect(service.media('r', 'm')).resolves.toBe(file);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'm', requestId: 'r' } }));
    expect(getMedia).toHaveBeenCalledWith('987');
  });

  it.each([
    ['no existe', null],
    ['es de texto', { ...voice, type: 'text', raw: { text: { body: 'hola' } } }],
    ['no trae id de archivo', { ...voice, raw: {} }],
  ])('da 404 si el mensaje %s', async (_, message) => {
    findFirst.mockResolvedValue(message);
    await expect(service.media('r', 'm')).rejects.toMatchObject({ status: 404 });
    expect(getMedia).not.toHaveBeenCalled();
  });

  it('da 410 pasados los 7 días, sin llamar a Meta', async () => {
    findFirst.mockResolvedValue({ ...voice, receivedAt: new Date(Date.now() - 8 * 24 * 60 * 60_000) });
    await expect(service.media('r', 'm')).rejects.toMatchObject({ status: 410 });
    expect(getMedia).not.toHaveBeenCalled();
  });

  it('un fallo de Meta da 502, nunca 401: la app cerraría la sesión', async () => {
    getMedia.mockRejectedValue(Object.assign(new Error('token vencido'), { status: 401 }));
    await expect(service.media('r', 'm')).rejects.toMatchObject({ status: 502 });
  });

  it('da 503 si WhatsApp no está configurado', async () => {
    getMedia.mockResolvedValue(null);
    await expect(service.media('r', 'm')).rejects.toMatchObject({ status: 503 });
  });
});

describe('aviso al conductor cuando cambia el servicio', () => {
  const realtime = { toAdmins: jest.fn(), toDrivers: jest.fn(), toUser: jest.fn() };
  const findUnique = jest.fn();
  const tx = {
    $queryRaw: jest.fn(),
    serviceRequest: { findUnique, update: jest.fn() },
    requestInterest: { deleteMany: jest.fn() },
    requestStatusChange: { create: jest.fn() },
  };
  const prisma = { $transaction: (fn: any) => fn(tx), serviceRequest: { findUnique } };
  const service = new RequestsService(prisma as any, realtime as any, {} as any, { labelFor: () => null } as any);
  const stored = (status: string, driver: object | null) =>
    findUnique.mockResolvedValue({
      id: 'r', status, assignedDriver: driver, client: { id: 'c', phone: '573001112233', _count: { requests: 1 } }, messages: [], interests: [],
    });

  beforeEach(() => jest.clearAllMocks());

  it('publicada: a todos los conductores, sin datos del cliente', async () => {
    stored('PUBLICADA', null);
    await service.update('r', { address: 'Calle 5' }, 'admin');
    expect(realtime.toDrivers.mock.calls).toEqual([['request.updated', { id: 'r' }]]);
    expect(realtime.toUser).not.toHaveBeenCalled();
  });

  it('asignada: solo al conductor del viaje', async () => {
    stored('ASIGNADA', { id: 'a' });
    await service.update('r', { address: 'Calle 5' }, 'admin');
    expect(realtime.toUser.mock.calls).toEqual([['a', 'request.updated', { id: 'r' }]]);
    expect(realtime.toDrivers).not.toHaveBeenCalled();
  });

  it('otro mensaje del cliente (ej. la ubicación) refresca a los conductores', async () => {
    stored('PUBLICADA', null);
    await service.notifyMessage('r', false);
    expect(realtime.toDrivers.mock.calls).toEqual([['request.updated', { id: 'r' }]]);
  });

  it('el primer mensaje solo publica la solicitud, sin aviso repetido', async () => {
    stored('PUBLICADA', null);
    await service.notifyMessage('r', true);
    expect(realtime.toDrivers.mock.calls.map(([event]) => event)).toEqual(['request.published']);
  });

  it('cancelada: solo el aviso de cancelación', async () => {
    stored('CANCELADA', null);
    await service.update('r', { address: 'Calle 5', status: 'CANCELADA' }, 'admin');
    expect(realtime.toDrivers.mock.calls).toEqual([['request.taken', { id: 'r' }]]);
  });
});

describe('datos personales que recibe cada conductor', () => {
  const driver = (id: string) => ({ id, name: `Conductor ${id}`, phone: `300000000${id}`, plate: `AAA00${id}`, carColor: 'rojo' });
  const row = (assigned: string | null) => ({
    id: 'r', status: assigned ? 'ASIGNADA' : 'PUBLICADA', address: 'Calle 5',
    client: { id: 'cliente-1', phone: '573001112233', profileName: 'Carmen', _count: { requests: 3 } },
    messages: [{ type: 'text', text: 'Recójanme en el parque, mi número es 3001112233', receivedAt: new Date() }],
    interests: ['1', '2'].map((id) => ({ createdAt: new Date(), driver: driver(id) })),
    assignedDriver: assigned && driver(assigned),
  });
  const realtime = { toAdmins: jest.fn(), toDrivers: jest.fn(), toUser: jest.fn() };
  const db = { findMany: jest.fn(), findFirst: jest.fn(), findUnique: jest.fn() };
  const service = new RequestsService({ serviceRequest: db } as any, realtime as any, {} as any, { labelFor: () => null } as any);
  beforeEach(() => jest.clearAllMocks());

  const expectNoPersonalData = (sent: unknown) => {
    for (const secret of ['573001112233', '3001112233', 'Carmen', 'cliente-1', '3000000002', 'Conductor 2', 'AAA002']) {
      expect(JSON.stringify(sent)).not.toContain(secret);
    }
  };

  it('en la lista ve dónde es y cuántos se reportaron, sin saber quién pide ni quiénes son los otros', async () => {
    db.findMany.mockResolvedValue([row(null)]);
    const [r] = await service.listForDriver('1');
    expectNoPersonalData(r);
    expect(r).toMatchObject({ address: 'Calle 5', lastMessage: { text: 'Recójanme en el parque, mi número es ***' } });
    expect(r.interested.map((d) => d.id)).toEqual(['1', '']);
  });

  it('el aviso de solicitud nueva tampoco los lleva, y a la administradora le llegan completos', async () => {
    db.findUnique.mockResolvedValue(row(null));
    await service.notifyChanged('r', true);
    expectNoPersonalData(realtime.toDrivers.mock.calls);
    expect(realtime.toAdmins.mock.calls[0][1].client).toMatchObject({ phone: '573001112233', name: 'Carmen' });
  });

  it('el asignado recibe el nombre y el celular del cliente para poder llamarlo', async () => {
    db.findFirst.mockResolvedValue(row('1'));
    const r = await service.mine('1');
    expect(r?.client).toMatchObject({ phone: '573001112233', name: 'Carmen' });
    expect(JSON.stringify(r)).not.toContain('Conductor 2');
  });
});

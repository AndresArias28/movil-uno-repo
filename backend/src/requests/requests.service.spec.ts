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

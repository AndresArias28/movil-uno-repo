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

  const tx = { serviceRequest: { findUnique: jest.fn(), updateMany: jest.fn() } };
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
    await service.assign('r', 'a');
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
    await expect(service.assign('r', 'a')).rejects.toMatchObject({ status: 409 });
    expect(whatsapp.sendToClient).not.toHaveBeenCalled();
  });

  it('da 409 si otro ganó la carrera dentro de la transacción', async () => {
    tx.serviceRequest.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.assign('r', 'a')).rejects.toMatchObject({ status: 409 });
  });

  it('da 400 si el conductor no se reportó', async () => {
    await expect(service.assign('r', 'z')).rejects.toMatchObject({ status: 400 });
  });

  it('da 400 si el conductor está inactivo', async () => {
    tx.serviceRequest.findUnique.mockResolvedValue({ ...open, interests: [{ driverId: 'a', driver: { ...ana, active: false } }] });
    await expect(service.assign('r', 'a')).rejects.toMatchObject({ status: 400 });
  });
});

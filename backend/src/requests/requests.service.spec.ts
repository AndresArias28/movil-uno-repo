import { RequestsService } from './requests.service';

describe('asignación', () => {
  const base = { id: 'r', clientId: 'c', status: 'PUBLICADA', assignedDriverId: null, interests: [
    { driverId: 'a', driver: { id: 'a', name: 'Ana', active: true, movilNumber: '12' } },
    { driverId: 'b', driver: { id: 'b', name: 'Beto', active: true } },
  ] };
  const tx = { serviceRequest: { findUnique: jest.fn(), updateMany: jest.fn() } };
  const prisma = { $transaction: jest.fn((fn) => fn(tx)), serviceRequest: { findUnique: jest.fn().mockResolvedValue({ id: 'r' }) } };
  const events = { emit: jest.fn() };
  const whatsapp = { sendToClient: jest.fn().mockResolvedValue(undefined) };
  const service = new RequestsService(prisma as any, events as any, whatsapp as any);
  beforeEach(() => { jest.clearAllMocks(); tx.serviceRequest.findUnique.mockResolvedValue(base); tx.serviceRequest.updateMany.mockResolvedValue({ count: 1 }); });
  it('asigna, avisa al elegido y cierra el interés de los demás', async () => {
    await service.assign('r', 'a');
    expect(tx.serviceRequest.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'ASIGNADA', assignedDriverId: 'a' }) }));
    expect(events.emit).toHaveBeenCalledWith({ type: 'asignado', requestId: 'r', audience: 'DRIVER', driverId: 'a' });
    expect(events.emit).toHaveBeenCalledWith({ type: 'tomado', requestId: 'r', audience: 'DRIVER', driverId: 'b' });
    expect(whatsapp.sendToClient).toHaveBeenCalledWith('c', 'r', expect.stringContaining('Ana'));
  });
  it('devuelve 409 cuando ya está asignada', async () => {
    tx.serviceRequest.findUnique.mockResolvedValue({ ...base, status: 'ASIGNADA', assignedDriverId: 'a' });
    await expect(service.assign('r', 'a')).rejects.toMatchObject({ status: 409 });
  });
  it('devuelve 400 para conductor no interesado', async () => {
    await expect(service.assign('r', 'z')).rejects.toMatchObject({ status: 400 });
  });
});

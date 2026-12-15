import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';

describe('login', () => {
  const prisma = { user: { findUnique: jest.fn() } };
  const jwt = { signAsync: jest.fn().mockResolvedValue('token') };
  const config = { get: jest.fn() };
  const service = new AuthService(prisma as any, jwt as any, config as any);
  const user = async (extra: Record<string, unknown> = {}) => ({
    id: 'a',
    role: 'ADMIN',
    name: 'Ana',
    phone: '3001234567',
    active: true,
    pinHash: await bcrypt.hash('1234', 4),
    ...extra,
  });

  it('entra con el PIN correcto', async () => {
    prisma.user.findUnique.mockResolvedValue(await user());
    await expect(service.login('3001234567', '1234')).resolves.toMatchObject({ token: 'token' });
  });

  it('rechaza el PIN incorrecto', async () => {
    prisma.user.findUnique.mockResolvedValue(await user());
    await expect(service.login('3001234567', '9999')).rejects.toThrow('Celular o PIN incorrectos');
  });

  it('rechaza al usuario inactivo', async () => {
    prisma.user.findUnique.mockResolvedValue(await user({ active: false }));
    await expect(service.login('3001234567', '1234')).rejects.toThrow('Celular o PIN incorrectos');
  });
});

describe('onModuleInit', () => {
  it('crea la cuenta de la administradora sin dejar su celular en el registro', async () => {
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'adm-1' }) } };
    const env: Record<string, string> = { ADMIN_PHONE: '3001234567', ADMIN_PIN: '4321' };
    const config = { get: jest.fn((k: string, d?: unknown) => env[k] ?? d) };
    const service = new AuthService(prisma as any, {} as any, config as any);
    const log = jest.spyOn((service as any).logger, 'log').mockImplementation(() => undefined);

    await service.onModuleInit();

    expect(prisma.user.create).toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('Cuenta de administradora creada (id adm-1)');
    expect(JSON.stringify(log.mock.calls)).not.toContain('3001234567');
  });
});

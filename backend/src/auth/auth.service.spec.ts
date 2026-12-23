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

describe('bloqueo por PIN errado', () => {
  const setup = async (env: Record<string, string> = {}) => {
    const user = { id: 'a', role: 'ADMIN', name: 'Ana', active: true, pinHash: await bcrypt.hash('1234', 4) };
    const prisma = { user: { findUnique: jest.fn(async ({ where }: any) => (where.phone === '3001234567' ? user : null)) } };
    const service = new AuthService(prisma as any, { signAsync: async () => 'token' } as any, { get: (k: string) => env[k] } as any);
    const fail = (n: number, phone = '3001234567') =>
      Promise.all(Array.from({ length: n }, () => service.login(phone, '9999').catch((e) => e.getStatus())));
    return { service, fail };
  };
  afterEach(() => jest.restoreAllMocks());

  it('tras 5 fallos bloquea hasta el PIN correcto, y se libera a los 15 minutos', async () => {
    const { service, fail } = await setup();
    const start = Date.now();
    const now = jest.spyOn(Date, 'now').mockReturnValue(start);
    // Simultáneos: ninguno se cuela por encima del límite.
    expect(await fail(7)).toEqual([401, 401, 401, 401, 401, 429, 429]);
    now.mockReturnValue(start + 14.5 * 60_000);
    await expect(service.login(' 3001234567 ', '1234')).rejects.toThrow('Vuelve a intentar en 1 minuto.');
    now.mockReturnValue(start + 15 * 60_000);
    await expect(service.login('3001234567', '1234')).resolves.toMatchObject({ token: 'token' });
  });

  it('entrar bien reinicia la cuenta de fallos', async () => {
    const { service, fail } = await setup();
    await fail(4);
    await service.login('3001234567', '1234');
    expect(await fail(5)).toEqual([401, 401, 401, 401, 401]);
  });

  it('trata igual a un celular sin cuenta y no bloquea a los demás', async () => {
    const { service, fail } = await setup();
    expect(await fail(6, '3000000000')).toEqual([401, 401, 401, 401, 401, 429]);
    await expect(service.login('3001234567', '1234')).resolves.toMatchObject({ token: 'token' });
  });

  it('usa los valores del .env', async () => {
    const { service, fail } = await setup({ LOGIN_MAX_FAILURES: '2', LOGIN_LOCK_MINUTES: '30' });
    expect(await fail(2)).toEqual([401, 401]);
    await expect(service.login('3001234567', '1234')).rejects.toThrow('en 30 minutos.');
  });
});

describe('verify', () => {
  const setup = (user: unknown, payload: Record<string, unknown> = {}) => {
    const findUnique = user instanceof Error ? jest.fn().mockRejectedValue(user) : jest.fn().mockResolvedValue(user);
    const jwt = { verifyAsync: jest.fn().mockResolvedValue({ sub: 'a', role: 'CONDUCTOR', name: 'Ana', ...payload }) };
    return new AuthService({ user: { findUnique } } as any, jwt as any, {} as any);
  };
  const ana = { id: 'a', role: 'CONDUCTOR', name: 'Ana', active: true, sessionVersion: 0 };

  it('acepta un token sin versión mientras la cuenta no haya cambiado', async () => {
    await expect(setup(ana).verify('t')).resolves.toEqual({ sub: 'a', role: 'CONDUCTOR', name: 'Ana' });
    await expect(setup({ ...ana, sessionVersion: 1 }).verify('t')).rejects.toThrow('Tu sesión se cerró');
  });

  it('rechaza la cuenta inactiva, la que ya no existe y la versión vieja', async () => {
    await expect(setup({ ...ana, active: false }).verify('t')).rejects.toThrow('Tu sesión se cerró');
    await expect(setup(null).verify('t')).rejects.toThrow('Tu sesión se cerró');
    await expect(setup({ ...ana, sessionVersion: 2 }, { sv: 1 }).verify('t')).rejects.toThrow('Tu sesión se cerró');
  });

  it('si falla la base de datos no responde 401, para que la app no cierre la sesión', async () => {
    await expect(setup(new Error('sin base')).verify('t')).rejects.toThrow('sin base');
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

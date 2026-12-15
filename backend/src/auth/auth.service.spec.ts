import { hash } from 'bcrypt';
import { AuthService } from './auth.service';

describe('login', () => {
  const prisma = { user: { findUnique: jest.fn() } };
  const jwt = { signAsync: jest.fn().mockResolvedValue('token') };
  const service = new AuthService(prisma as any, jwt as any);
  it('rechaza contraseña incorrecta', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'a', phone: '573001234567', active: true, passwordHash: await hash('correcta123', 4) });
    await expect(service.login('573001234567', 'incorrecta')).rejects.toThrow('Credenciales inválidas');
  });
  it('rechaza usuario inactivo', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'a', phone: '573001234567', active: false, passwordHash: await hash('correcta123', 4) });
    await expect(service.login('573001234567', 'correcta123')).rejects.toThrow('Credenciales inválidas');
  });
});

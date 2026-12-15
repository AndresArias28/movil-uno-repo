import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';

export const publicUser = (user: { id: string; phone: string; name: string; role: string; active: boolean; movilNumber?: string | null; plate?: string | null; monthlyFee?: number | null; createdAt?: Date }) => ({
  id: user.id, phone: user.phone, name: user.name, role: user.role, active: user.active,
  movilNumber: user.movilNumber, plate: user.plate, monthlyFee: user.monthlyFee, createdAt: user.createdAt,
});

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService) {}

  async login(phone: string, password: string) {
    const user = phone && await this.prisma.user.findUnique({ where: { phone } });
    if (!user || !user.active || !password || !(await compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Credenciales inválidas');
    }
    return { token: await this.jwt.signAsync({ sub: user.id }), user: publicUser(user) };
  }
}

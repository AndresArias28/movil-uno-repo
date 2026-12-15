import { Injectable, Logger, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuthUser {
  sub: string;
  role: Role;
  name: string;
}

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  /** Crea la cuenta de la administradora la primera vez, con ADMIN_PHONE y ADMIN_PIN del .env. */
  async onModuleInit() {
    const phone = this.config.get<string>('ADMIN_PHONE');
    const pin = this.config.get<string>('ADMIN_PIN');
    if (!phone || !pin) return;
    const exists = await this.prisma.user.findUnique({ where: { phone } });
    if (exists) return;
    const admin = await this.prisma.user.create({
      data: { role: 'ADMIN', name: this.config.get('ADMIN_NAME', 'Administradora'), phone, pinHash: await bcrypt.hash(pin, 10) },
    });
    // Ley 1581: se registra el id interno, nunca el celular.
    this.logger.log(`Cuenta de administradora creada (id ${admin.id})`);
  }

  async login(phone: string, pin: string) {
    const user = await this.prisma.user.findUnique({ where: { phone: (phone ?? '').trim() } });
    if (!user || !user.active || !(await bcrypt.compare(pin ?? '', user.pinHash))) {
      throw new UnauthorizedException('Celular o PIN incorrectos');
    }
    const payload: AuthUser = { sub: user.id, role: user.role, name: user.name };
    return { token: await this.jwt.signAsync(payload), user: { id: user.id, role: user.role, name: user.name } };
  }

  verify(token: string): Promise<AuthUser> {
    return this.jwt.verifyAsync<AuthUser>(token);
  }
}

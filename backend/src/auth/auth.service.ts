import { HttpException, HttpStatus, Injectable, Logger, OnModuleInit, UnauthorizedException } from '@nestjs/common';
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

/** Lo que va firmado en el token. Los emitidos antes de existir `sv` equivalen a la versión 0. */
type TokenPayload = AuthUser & { sv?: number };

export const SESSION_CLOSED = 'Tu sesión se cerró. Vuelve a entrar; si no puedes, comunícate con la oficina.';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);
  // shortcut: en memoria, se borra al reiniciar la API; pasar a la base de datos si hay más de un proceso.
  private readonly failures = new Map<string, { count: number; until: number }>();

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
    phone = (phone ?? '').trim();
    const user = await this.prisma.user.findUnique({ where: { phone } });
    this.countAttempt(phone);
    if (!user || !user.active || !(await bcrypt.compare(pin ?? '', user.pinHash))) {
      throw new UnauthorizedException('Celular o PIN incorrectos');
    }
    this.failures.delete(phone);
    const payload: TokenPayload = { sub: user.id, role: user.role, name: user.name, sv: user.sessionVersion };
    return { token: await this.jwt.signAsync(payload), user: { id: user.id, role: user.role, name: user.name } };
  }

  /**
   * Cuenta el intento como fallido antes de comparar el PIN, para que varios intentos simultáneos no pasen el límite.
   * También cuenta celulares sin cuenta: así el bloqueo no revela quién está registrado.
   */
  private countAttempt(phone: string) {
    const now = Date.now();
    for (const [key, f] of this.failures) if (f.until <= now) this.failures.delete(key);
    const failed = this.failures.get(phone) ?? { count: 0, until: 0 };
    if (failed.count >= (Number(this.config.get('LOGIN_MAX_FAILURES')) || 5)) {
      const minutes = Math.ceil((failed.until - now) / 60_000);
      throw new HttpException(
        `Demasiados intentos fallidos. Vuelve a intentar en ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const lockMs = (Number(this.config.get('LOGIN_LOCK_MINUTES')) || 15) * 60_000;
    this.failures.set(phone, { count: failed.count + 1, until: now + lockMs });
  }

  /**
   * Valida la firma y que la cuenta siga activa con la misma versión de sesión.
   * Un fallo de la base de datos no se traduce a 401: la app cerraría la sesión sin motivo.
   */
  async verify(token: string): Promise<AuthUser> {
    const payload = await this.jwt.verifyAsync<TokenPayload>(token).catch(() => {
      throw new UnauthorizedException(SESSION_CLOSED);
    });
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, name: true, active: true, sessionVersion: true },
    });
    if (!user?.active || user.sessionVersion !== (payload.sv ?? 0)) throw new UnauthorizedException(SESSION_CLOSED);
    return { sub: user.id, role: user.role, name: user.name };
  }
}

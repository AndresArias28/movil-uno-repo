import { Logger, UnauthorizedException } from '@nestjs/common';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service';

export const ADMINS_ROOM = 'admins';
export const DRIVERS_ROOM = 'drivers';

/**
 * Canal en tiempo real. La app se conecta con su token en `auth.token`.
 * La administradora entra a la sala "admins", los conductores a "drivers", y cada usuario
 * entra además a su sala "user:<id>".
 */
@WebSocketGateway({ cors: { origin: '*' } })
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);
  @WebSocketServer() server: Server;

  constructor(private readonly auth: AuthService) {}

  async handleConnection(socket: Socket) {
    try {
      const token = socket.handshake.auth?.token ?? String(socket.handshake.headers.authorization ?? '').replace('Bearer ', '');
      const user = await this.auth.verify(token);
      socket.data.user = user;
      await socket.join(`user:${user.sub}`);
      await socket.join(user.role === 'ADMIN' ? ADMINS_ROOM : DRIVERS_ROOM);
    } catch (e) {
      if (!(e instanceof UnauthorizedException)) {
        // Falla nuestra (p. ej. la base de datos): se corta solo el transporte y así la app reintenta.
        this.logger.error('No se pudo validar una conexión en tiempo real');
        socket.conn.close();
        return;
      }
      socket.emit('error', 'No autorizado');
      socket.disconnect(true);
    }
  }

  /** Avisa a los teléfonos de ese usuario que su sesión terminó y corta sus conexiones. */
  closeSessions(userId: string) {
    this.toUser(userId, 'session.closed', {});
    this.server?.in(`user:${userId}`).disconnectSockets(true);
  }

  toAdmins(event: string, data: unknown) {
    this.server?.to(ADMINS_ROOM).emit(event, data);
  }

  toDrivers(event: string, data: unknown) {
    this.server?.to(DRIVERS_ROOM).emit(event, data);
  }

  toUser(userId: string, event: string, data: unknown) {
    this.server?.to(`user:${userId}`).emit(event, data);
  }
}

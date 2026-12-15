import { Injectable } from '@nestjs/common';
import { EventEmitter } from 'events';
import { Observable } from 'rxjs';
import { Role } from '@prisma/client';

export type DispatchEvent = { type: string; requestId: string; driverId?: string; audience: 'ADMIN' | 'ALL_DRIVERS' | 'DRIVER' };

@Injectable()
export class EventsService {
  private readonly emitter = new EventEmitter();
  emit(event: DispatchEvent) { this.emitter.emit('change', event); }
  stream(role: Role, userId: string): Observable<{ data: DispatchEvent | { type: string } }> {
    return new Observable((subscriber) => {
      const allowed = (event: DispatchEvent) => role === 'ADMIN' ? event.audience === 'ADMIN' :
        event.audience === 'ALL_DRIVERS' || (event.audience === 'DRIVER' && event.driverId === userId);
      const onChange = (event: DispatchEvent) => { if (allowed(event)) subscriber.next({ data: event }); };
      this.emitter.on('change', onChange);
      const timer = setInterval(() => subscriber.next({ data: { type: 'heartbeat' } }), 25000);
      return () => { clearInterval(timer); this.emitter.off('change', onChange); };
    });
  }
}

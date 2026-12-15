import { Controller, Req, Sse, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthRequest } from '../auth/auth.guard';
import { EventsService } from './events.service';

@Controller('events')
@UseGuards(AuthGuard)
export class EventsController {
  constructor(private readonly events: EventsService) {}
  @Sse()
  stream(@Req() req: AuthRequest) { return this.events.stream(req.user.role, req.user.id); }
}

import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Req, StreamableFile, UseGuards } from '@nestjs/common';
import { RequestStatus } from '@prisma/client';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { AuthUser } from '../auth/auth.service';
import { RequestsService } from './requests.service';

@Controller('requests')
@UseGuards(AuthGuard)
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  // --- Administradora ---

  @Get()
  @Roles('ADMIN')
  list(@Query('scope') scope?: 'open' | 'today') {
    return this.requests.list(scope === 'today' ? 'today' : 'open');
  }

  @Get('mine')
  @Roles('CONDUCTOR')
  mine(@Req() req: { user: AuthUser }) {
    return this.requests.mine(req.user.sub);
  }

  /** Viajes publicados que el conductor puede tomar. */
  @Get('open')
  @Roles('CONDUCTOR')
  open(@Req() req: { user: AuthUser }) {
    return this.requests.listForDriver(req.user.sub);
  }

  @Get(':id')
  @Roles('ADMIN')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.requests.detail(id);
  }

  /** Nota de voz o foto del cliente. Datos personales: solo administradoras y sin copia en cachés intermedias. */
  @Get(':id/messages/:messageId/media')
  @Roles('ADMIN')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async media(@Param('id', ParseUUIDPipe) id: string, @Param('messageId', ParseUUIDPipe) messageId: string) {
    const { data, mimeType } = await this.requests.media(id, messageId);
    return new StreamableFile(data, { type: mimeType, length: data.length });
  }

  @Patch(':id')
  @Roles('ADMIN')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { address?: string; status?: RequestStatus },
    @Req() req: { user: AuthUser },
  ) {
    return this.requests.update(id, body ?? {}, req.user.sub);
  }

  @Post(':id/reply')
  @Roles('ADMIN')
  reply(@Param('id', ParseUUIDPipe) id: string, @Body() body: { text?: string }) {
    return this.requests.reply(id, body?.text ?? '');
  }

  @Post(':id/assign')
  @Roles('ADMIN')
  assign(@Param('id', ParseUUIDPipe) id: string, @Body() body: { driverId?: string }, @Req() req: { user: AuthUser }) {
    return this.requests.assign(id, body?.driverId ?? '', req.user.sub);
  }

  // --- Conductor ---

  @Post(':id/interest')
  @Roles('CONDUCTOR')
  interest(@Param('id', ParseUUIDPipe) id: string, @Req() req: { user: AuthUser }) {
    return this.requests.interest(id, req.user.sub);
  }

  @Delete(':id/interest')
  @Roles('CONDUCTOR')
  withdraw(@Param('id', ParseUUIDPipe) id: string, @Req() req: { user: AuthUser }) {
    return this.requests.withdraw(id, req.user.sub);
  }

  @Post(':id/start')
  @Roles('CONDUCTOR')
  start(@Param('id', ParseUUIDPipe) id: string, @Req() req: { user: AuthUser }) {
    return this.requests.advance(id, req.user.sub, 'start');
  }

  @Post(':id/finish')
  @Roles('CONDUCTOR')
  finish(@Param('id', ParseUUIDPipe) id: string, @Req() req: { user: AuthUser }) {
    return this.requests.advance(id, req.user.sub, 'finish');
  }
}

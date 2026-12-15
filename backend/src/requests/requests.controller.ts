import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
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
  open() {
    return this.requests.listForDriver();
  }

  @Get(':id')
  @Roles('ADMIN')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.requests.detail(id);
  }

  @Patch(':id')
  @Roles('ADMIN')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: { address?: string; status?: RequestStatus }) {
    return this.requests.update(id, body ?? {});
  }

  @Post(':id/reply')
  @Roles('ADMIN')
  reply(@Param('id', ParseUUIDPipe) id: string, @Body() body: { text?: string }) {
    return this.requests.reply(id, body?.text ?? '');
  }

  @Post(':id/assign')
  @Roles('ADMIN')
  assign(@Param('id', ParseUUIDPipe) id: string, @Body() body: { driverId?: string }) {
    return this.requests.assign(id, body?.driverId ?? '');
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

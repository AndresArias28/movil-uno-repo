import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { RequestStatus } from '@prisma/client';
import { AuthGuard, AuthRequest, Roles } from '../auth/auth.guard';
import { RequestsService } from './requests.service';

@Controller('requests')
@UseGuards(AuthGuard)
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}
  @Get() @Roles('ADMIN') list(@Query('status') status?: RequestStatus) { return this.requests.list(status); }
  @Get('open') @Roles('CONDUCTOR') open() { return this.requests.open(); }
  @Get('mine') @Roles('CONDUCTOR') mine(@Req() req: AuthRequest) { return this.requests.mine(req.user.id); }
  @Get(':id') @Roles('ADMIN') one(@Param('id') id: string) { return this.requests.one(id); }
  @Post(':id/reply') @Roles('ADMIN') reply(@Param('id') id: string, @Body() body: { text: string }) { return this.requests.reply(id, body?.text); }
  @Post(':id/publish') @Roles('ADMIN') publish(@Param('id') id: string) { return this.requests.publish(id); }
  @Post(':id/assign') @Roles('ADMIN') assign(@Param('id') id: string, @Body() body: { driverId: string }) { return this.requests.assign(id, body?.driverId); }
  @Patch(':id/status') @Roles('ADMIN') status(@Param('id') id: string, @Body() body: { status: RequestStatus }) { return this.requests.status(id, body?.status); }
  @Post(':id/interest') @Roles('CONDUCTOR') interest(@Param('id') id: string, @Req() req: AuthRequest) { return this.requests.interest(id, req.user.id); }
  @Delete(':id/interest') @Roles('CONDUCTOR') withdraw(@Param('id') id: string, @Req() req: AuthRequest) { return this.requests.withdraw(id, req.user.id); }
  @Post(':id/start') @Roles('CONDUCTOR') start(@Param('id') id: string, @Req() req: AuthRequest) { return this.requests.advance(id, req.user.id, 'start'); }
  @Post(':id/finish') @Roles('CONDUCTOR') finish(@Param('id') id: string, @Req() req: AuthRequest) { return this.requests.advance(id, req.user.id, 'finish'); }
}

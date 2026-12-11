import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { RequestStatus } from '@prisma/client';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { RequestsService } from './requests.service';

@Controller('requests')
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Get()
  list(@Query('scope') scope?: 'open' | 'today') {
    return this.requests.list(scope === 'today' ? 'today' : 'open');
  }

  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.requests.detail(id);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: { address?: string; status?: RequestStatus }) {
    return this.requests.update(id, body ?? {});
  }
}

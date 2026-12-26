import { BadRequestException, Body, Controller, Delete, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { AuthUser } from '../auth/auth.service';
import { PrivacyService } from './privacy.service';

type AuthRequest = { user: AuthUser };

/** Eliminación de datos personales (Ley 1581). Solo administradores. */
@Controller()
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  /** Es POST para que el celular no quede en la URL. */
  @Post('clients/search')
  @HttpCode(200)
  search(@Body() body: { phone?: string }) {
    if (typeof body?.phone !== 'string' || !/^\d{10,15}$/.test(body.phone.replace(/\D/g, ''))) {
      throw new BadRequestException('El celular debe tener 10 dígitos');
    }
    return this.privacy.findClient(body.phone);
  }

  @Delete('clients/:id')
  deleteClient(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthRequest) {
    return this.privacy.deleteClient(id, req.user.sub);
  }

  @Delete('drivers/:id')
  deleteDriver(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthRequest) {
    return this.privacy.deleteUser(id, 'CONDUCTOR', req.user.sub);
  }

  @Delete('admins/:id')
  deleteAdmin(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthRequest) {
    return this.privacy.deleteUser(id, 'ADMIN', req.user.sub);
  }
}

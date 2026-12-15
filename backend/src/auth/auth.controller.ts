import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthService, publicUser } from './auth.service';
import { AuthGuard, AuthRequest } from './auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  login(@Body() body: { phone: string; password: string }) { return this.auth.login(body?.phone, body?.password); }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@Req() req: AuthRequest) { return publicUser(req.user); }
}

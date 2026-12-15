import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';

@Module({
  imports: [JwtModule.registerAsync({ inject: [ConfigService], useFactory: (config: ConfigService) => {
    const secret = config.get<string>('JWT_SECRET');
    if (!secret) throw new Error('Falta JWT_SECRET');
    return { secret, signOptions: { expiresIn: '90d' } };
  } })],
  controllers: [AuthController], providers: [AuthService, AuthGuard], exports: [AuthGuard],
})
export class AuthModule {}

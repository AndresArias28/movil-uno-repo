import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminsController } from './admins.controller';
import { UsersController } from './users.controller';

@Module({ imports: [AuthModule], controllers: [UsersController, AdminsController] })
export class UsersModule {}

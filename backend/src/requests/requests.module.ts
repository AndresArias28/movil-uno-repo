import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { RequestsController } from './requests.controller';
import { RequestsService } from './requests.service';

@Module({ imports: [AuthModule, WhatsappModule], controllers: [RequestsController], providers: [RequestsService] })
export class RequestsModule {}

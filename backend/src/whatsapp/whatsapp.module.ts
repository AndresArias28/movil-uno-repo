import { Module } from '@nestjs/common';
import { WhatsappController } from './whatsapp.controller';
import { SimulatorController } from './simulator.controller';
import { WhatsappAdminController } from './whatsapp-admin.controller';
import { WhatsappService } from './whatsapp.service';
import { WhatsappCloudProvider } from './whatsapp-cloud.provider';
import { MESSAGING_PROVIDER } from '../messaging/messaging-provider';

@Module({
  controllers: [WhatsappController, SimulatorController, WhatsappAdminController],
  providers: [WhatsappService, WhatsappCloudProvider, { provide: MESSAGING_PROVIDER, useExisting: WhatsappCloudProvider }],
})
export class WhatsappModule {}

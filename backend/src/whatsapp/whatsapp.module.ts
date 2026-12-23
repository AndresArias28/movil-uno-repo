import { Global, Module } from '@nestjs/common';
import { WhatsappController } from './whatsapp.controller';
import { SimulatorController } from './simulator.controller';
import { WhatsappAdminController } from './whatsapp-admin.controller';
import { WhatsappService } from './whatsapp.service';
import { WhatsappCloudProvider } from './whatsapp-cloud.provider';
import { WhatsappLines } from './whatsapp-lines';
import { MESSAGING_PROVIDER } from '../messaging/messaging-provider';

@Global()
@Module({
  controllers: [WhatsappController, SimulatorController, WhatsappAdminController],
  providers: [WhatsappLines, WhatsappService, WhatsappCloudProvider, { provide: MESSAGING_PROVIDER, useExisting: WhatsappCloudProvider }],
  exports: [WhatsappService, WhatsappLines],
})
export class WhatsappModule {}

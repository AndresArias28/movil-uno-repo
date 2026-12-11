import { Module } from '@nestjs/common';
import { WhatsappController } from './whatsapp.controller';
import { SimulatorController } from './simulator.controller';
import { WhatsappService } from './whatsapp.service';
import { WhatsappCloudProvider } from './whatsapp-cloud.provider';
import { MESSAGING_PROVIDER } from '../messaging/messaging-provider';

@Module({
  controllers: [WhatsappController, SimulatorController],
  providers: [WhatsappService, { provide: MESSAGING_PROVIDER, useClass: WhatsappCloudProvider }],
})
export class WhatsappModule {}

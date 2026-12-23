import { BadRequestException, Body, Controller, NotFoundException, Post, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { RequestsService } from '../requests/requests.service';
import { WhatsappService } from './whatsapp.service';
import { WhatsappLines } from './whatsapp-lines';

/**
 * Simula un mensaje de WhatsApp entrante, para probar la bandeja sin la cuenta de Meta.
 * Solo existe si ENABLE_SIMULATOR=true. Apagarlo en producción.
 */
@Controller('dev')
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class SimulatorController {
  constructor(
    private readonly whatsapp: WhatsappService,
    private readonly requests: RequestsService,
    private readonly config: ConfigService,
    private readonly lines: WhatsappLines,
  ) {}

  @Post('simulate-message')
  async simulate(@Body() body: { phone?: string; name?: string; text?: string; latitude?: number; longitude?: number; line?: string }) {
    if (this.config.get('ENABLE_SIMULATOR') !== 'true') throw new NotFoundException();
    const line = body?.line ? this.lines.find(body.line) : this.lines.main;
    if (body?.line && !line) throw new BadRequestException('Esa línea no está en WHATSAPP_LINES');
    const isLocation = body?.latitude != null && body?.longitude != null;
    const result = await this.whatsapp.handle({
      waId: `sim.${randomUUID()}`,
      from: body?.phone || '573000000000',
      phoneNumberId: line?.id,
      profileName: body?.name || 'Cliente de prueba',
      type: isLocation ? 'location' : 'text',
      text: body?.text || (isLocation ? undefined : 'Necesito un carro'),
      latitude: body?.latitude,
      longitude: body?.longitude,
      sentAt: new Date(),
      raw: { simulated: true, ...body },
    });
    return this.requests.notifyChanged(result.requestId!, result.newRequest);
  }
}

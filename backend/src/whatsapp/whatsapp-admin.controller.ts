import { BadRequestException, BadGatewayException, Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { WhatsappApiError, WhatsappCloudProvider } from './whatsapp-cloud.provider';

/** Herramientas de la administradora para comprobar la conexión con Meta. */
@Controller('whatsapp')
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class WhatsappAdminController {
  constructor(private readonly cloud: WhatsappCloudProvider) {}

  /** Qué variables están puestas y qué responde Meta con ellas (número, calidad, plantillas). */
  @Get('estado')
  status() {
    return this.cloud.status();
  }

  /**
   * Envía una plantilla de prueba. Por defecto "hello_world", que Meta crea en toda cuenta nueva.
   * Mientras la app esté en modo desarrollo, el número debe estar en la lista de destinatarios de prueba.
   */
  @Post('prueba')
  async test(@Body() body: { to?: string; template?: string; language?: string; bodyParams?: string[] }) {
    const to = String(body?.to ?? '').replace(/\D/g, '');
    if (to.length < 10 || to.length > 15) {
      throw new BadRequestException('Número inválido. Usa el indicativo del país, ej. 573001234567');
    }
    try {
      const sent = await this.cloud.sendTemplate(to, {
        name: body.template || 'hello_world',
        language: body.language || 'en_US',
        bodyParams: Array.isArray(body.bodyParams) ? body.bodyParams.map(String) : undefined,
      });
      if (!sent) throw new BadRequestException('Falta WHATSAPP_ACCESS_TOKEN o WHATSAPP_PHONE_NUMBER_ID en el .env');
      return { id: sent.id };
    } catch (e) {
      if (e instanceof WhatsappApiError) throw new BadGatewayException(e.message);
      throw e;
    }
  }
}

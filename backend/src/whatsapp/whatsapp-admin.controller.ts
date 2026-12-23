import { BadRequestException, BadGatewayException, Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { WhatsappApiError, WhatsappCloudProvider } from './whatsapp-cloud.provider';
import { WhatsappLines } from './whatsapp-lines';

/** Herramientas de la administradora para comprobar la conexión con Meta. */
@Controller('whatsapp')
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class WhatsappAdminController {
  constructor(
    private readonly cloud: WhatsappCloudProvider,
    private readonly lines: WhatsappLines,
  ) {}

  /** Qué variables están puestas y qué responde Meta con ellas (líneas, calidad, plantillas). */
  @Get('estado')
  status() {
    return this.cloud.status();
  }

  /**
   * Envía una plantilla de prueba, por la línea `line` (nombre o ID) o por la principal. Por defecto "hello_world", que Meta crea en toda cuenta nueva.
   * Mientras la app esté en modo desarrollo, el número debe estar en la lista de destinatarios de prueba.
   */
  @Post('prueba')
  async test(@Body() body: { to?: string; line?: string; template?: string; language?: string; bodyParams?: string[] }) {
    const to = String(body?.to ?? '').replace(/\D/g, '');
    if (to.length < 10 || to.length > 15) {
      throw new BadRequestException('Número inválido. Usa el indicativo del país, ej. 573001234567');
    }
    const line = body.line ? this.lines.find(body.line) : this.lines.main;
    if (body.line && !line) throw new BadRequestException('Esa línea no está en WHATSAPP_LINES');
    try {
      const sent = await this.cloud.sendTemplate(to, {
        name: body.template || 'hello_world',
        language: body.language || 'en_US',
        bodyParams: Array.isArray(body.bodyParams) ? body.bodyParams.map(String) : undefined,
      }, line?.id);
      if (!sent) throw new BadRequestException('Falta WHATSAPP_ACCESS_TOKEN o WHATSAPP_LINES en el .env');
      return { id: sent.id };
    } catch (e) {
      if (e instanceof WhatsappApiError) throw new BadGatewayException(e.message);
      throw e;
    }
  }
}

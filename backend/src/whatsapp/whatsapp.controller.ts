import {
  Body, Controller, ForbiddenException, Get, Headers, HttpCode, Logger, Post, Query, RawBodyRequest, Req, UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { WhatsappService } from './whatsapp.service';
import { RequestsService } from '../requests/requests.service';
import { isValidSignature, parseEchoes, parseStatuses, parseWebhook } from './webhook-parser';
import { WhatsappLines } from './whatsapp-lines';

@Controller('webhook/whatsapp')
export class WhatsappController {
  private readonly logger = new Logger(WhatsappController.name);

  constructor(
    private readonly service: WhatsappService,
    private readonly requests: RequestsService,
    private readonly config: ConfigService,
    private readonly lines: WhatsappLines,
  ) {}

  /** Verificación que hace Meta al registrar el webhook. */
  @Get()
  verify(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ): string {
    if (mode === 'subscribe' && token && token === this.config.get('WHATSAPP_VERIFY_TOKEN')) {
      return challenge;
    }
    throw new ForbiddenException();
  }

  @Post()
  @HttpCode(200)
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Body() body: unknown,
  ) {
    const secret = this.config.get<string>('WHATSAPP_APP_SECRET');
    if (!secret || !isValidSignature(req.rawBody, signature, secret)) {
      throw new UnauthorizedException('Firma inválida');
    }
    for (const msg of parseWebhook(body)) {
      if (!this.isOurLine(msg)) continue;
      const result = await this.service.handle(msg);
      // Ley 1581: en los registros va el id interno del cliente, nunca su número.
      this.logger.log(`Mensaje ${msg.waId}: ${JSON.stringify(result)}`);
      if (result.requestId) {
        await this.requests.notifyMessage(result.requestId, result.newRequest).catch((e) => this.logger.error(e));
      }
      if (result.newRequest && result.clientId) {
        void this.service.acknowledge(msg.from, result.clientId, result.requestId, msg.phoneNumberId);
      }
    }
    for (const echo of parseEchoes(body)) {
      if (!this.isOurLine(echo)) continue;
      const result = await this.service.handleEcho(echo);
      this.logger.log(`Respuesta desde el celular ${echo.waId}: ${JSON.stringify(result)}`);
      if (result.requestId) {
        await this.requests.notifyChanged(result.requestId, false).catch((e) => this.logger.error(e));
      }
    }
    for (const status of parseStatuses(body)) {
      await this.service.handleStatus(status);
    }
    return { ok: true };
  }

  /**
   * Un mensaje a un número sin configurar no se procesa, pero queda en el registro para poder agregarlo.
   * Se registra el Phone Number ID de Meta, que no es un teléfono.
   */
  private isOurLine({ waId, phoneNumberId }: { waId: string; phoneNumberId?: string }): boolean {
    if (this.lines.accepts(phoneNumberId)) return true;
    this.logger.error(`Mensaje ${waId} descartado: la línea ${phoneNumberId} no está en WHATSAPP_LINES`);
    return false;
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Envío de mensajes por la WhatsApp Cloud API. */
@Injectable()
export class WhatsappClient {
  private readonly logger = new Logger(WhatsappClient.name);

  constructor(private readonly config: ConfigService) {}

  async sendText(to: string, body: string): Promise<void> {
    const phoneNumberId = this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID');
    const token = this.config.get<string>('WHATSAPP_ACCESS_TOKEN');
    const version = this.config.get<string>('WHATSAPP_GRAPH_VERSION', 'v23.0');
    if (!phoneNumberId || !token) {
      this.logger.warn('WhatsApp no configurado: no se envía la respuesta');
      return;
    }
    const res = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body } }),
    });
    if (!res.ok) {
      throw new Error(`WhatsApp respondió ${res.status}: ${await res.text()}`);
    }
  }
}

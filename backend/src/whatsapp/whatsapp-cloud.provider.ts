import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MessagingProvider, TemplateMessage } from '../messaging/messaging-provider';
import { maskPhones } from '../common/redact';

const GRAPH_URL = 'https://graph.facebook.com';
const DEFAULT_VERSION = 'v26.0';
const TIMEOUT_MS = 10_000;

/** Error de la Graph API sin datos personales: solo código y mensaje de Meta. */
export class WhatsappApiError extends Error {
  constructor(readonly status: number, readonly code?: number, detail?: string) {
    super(`WhatsApp respondió ${status}${code ? ` (código ${code})` : ''}${detail ? `: ${detail}` : ''}`);
  }
}

/** Proveedor de mensajería: WhatsApp Cloud API oficial de Meta. */
@Injectable()
export class WhatsappCloudProvider implements MessagingProvider {
  private readonly logger = new Logger(WhatsappCloudProvider.name);

  constructor(private readonly config: ConfigService) {}

  sendText(to: string, body: string) {
    return this.send({ to, type: 'text', text: { body } });
  }

  sendTemplate(to: string, t: TemplateMessage) {
    const components = t.bodyParams?.length
      ? [{ type: 'body', parameters: t.bodyParams.map((text) => ({ type: 'text', text })) }]
      : undefined;
    return this.send({ to, type: 'template', template: { name: t.name, language: { code: t.language }, components } });
  }

  /** Datos del número y de la cuenta de WhatsApp Business, para comprobar que los IDs y el token sirven. */
  async status() {
    const { token, phoneNumberId, wabaId } = this.settings();
    const out: Record<string, unknown> = {
      configured: {
        WHATSAPP_ACCESS_TOKEN: !!token,
        WHATSAPP_PHONE_NUMBER_ID: !!phoneNumberId,
        WHATSAPP_WABA_ID: !!wabaId,
        WHATSAPP_APP_SECRET: !!this.config.get('WHATSAPP_APP_SECRET'),
        WHATSAPP_VERIFY_TOKEN: !!this.config.get('WHATSAPP_VERIFY_TOKEN'),
      },
    };
    if (token && phoneNumberId) {
      out.phoneNumber = await this.graph('GET', `${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`)
        .catch((e: Error) => ({ error: e.message }));
    }
    if (token && wabaId) {
      out.templates = await this.graph<{ data: { name: string; language: string; status: string }[] }>(
        'GET', `${wabaId}/message_templates?fields=name,language,status&limit=100`,
      )
        .then((r) => r.data.map(({ name, language, status }) => ({ name, language, status })))
        .catch((e: Error) => ({ error: e.message }));
    }
    return out;
  }

  private settings() {
    return {
      token: this.config.get<string>('WHATSAPP_ACCESS_TOKEN'),
      phoneNumberId: this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID'),
      wabaId: this.config.get<string>('WHATSAPP_WABA_ID'),
    };
  }

  private async send(message: Record<string, unknown>): Promise<{ id: string } | null> {
    const { token, phoneNumberId } = this.settings();
    if (!phoneNumberId || !token) {
      this.logger.warn('WhatsApp no configurado: no se envía el mensaje');
      return null;
    }
    // Sin reintentos automáticos: si la respuesta se pierde, reintentar podría enviar el mensaje dos veces.
    const data = await this.graph<{ messages?: { id: string }[] }>('POST', `${phoneNumberId}/messages`, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      ...message,
    });
    return { id: data.messages?.[0]?.id ?? '' };
  }

  private async graph<T = unknown>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const version = this.config.get<string>('WHATSAPP_GRAPH_VERSION') || DEFAULT_VERSION;
    const res = await fetch(`${GRAPH_URL}/${version}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.settings().token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      // Solo se conservan código y mensaje: el cuerpo completo puede repetir el número del destinatario.
      const err = (await res.json().catch(() => null)) as { error?: { code?: number; message?: string } } | null;
      throw new WhatsappApiError(res.status, err?.error?.code, err?.error?.message && maskPhones(err.error.message));
    }
    return (await res.json()) as T;
  }
}

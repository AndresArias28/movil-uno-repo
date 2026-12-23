import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MediaFile, MessagingProvider, TemplateMessage } from '../messaging/messaging-provider';
import { maskPhones } from '../common/redact';
import { WhatsappLines } from './whatsapp-lines';

const GRAPH_URL = 'https://graph.facebook.com';
const DEFAULT_VERSION = 'v26.0';
const TIMEOUT_MS = 10_000;
const MAX_MEDIA_BYTES = 16 * 1024 * 1024; // tope de Meta para audio; las fotos llegan hasta 5 MB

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

  constructor(
    private readonly config: ConfigService,
    private readonly lines: WhatsappLines,
  ) {}

  sendText(to: string, body: string, from?: string) {
    return this.send(from, { to, type: 'text', text: { body } });
  }

  sendTemplate(to: string, t: TemplateMessage, from?: string) {
    const components = t.bodyParams?.length
      ? [{ type: 'body', parameters: t.bodyParams.map((text) => ({ type: 'text', text })) }]
      : undefined;
    return this.send(from, { to, type: 'template', template: { name: t.name, language: { code: t.language }, components } });
  }

  /** Meta entrega primero una URL que vence a los 5 minutos; el archivo se baja de ahí con el mismo token. */
  async getMedia(mediaId: string): Promise<MediaFile | null> {
    const { token } = this.settings();
    if (!token) return null;
    const meta = await this.graph<{ url: string; mime_type: string; file_size?: number }>('GET', encodeURIComponent(mediaId));
    if (Number(meta.file_size ?? 0) > MAX_MEDIA_BYTES) throw new Error('El archivo supera el tamaño permitido');
    const res = await fetch(meta.url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new WhatsappApiError(res.status);
    return { data: Buffer.from(await res.arrayBuffer()), mimeType: meta.mime_type };
  }

  /** Datos de cada línea y de la cuenta de WhatsApp Business, para comprobar que los IDs y el token sirven. */
  async status() {
    const { token, wabaId } = this.settings();
    const out: Record<string, unknown> = {
      configured: {
        WHATSAPP_ACCESS_TOKEN: !!token,
        WHATSAPP_LINES: this.lines.all.length > 0,
        WHATSAPP_WABA_ID: !!wabaId,
        WHATSAPP_APP_SECRET: !!this.config.get('WHATSAPP_APP_SECRET'),
        WHATSAPP_VERIFY_TOKEN: !!this.config.get('WHATSAPP_VERIFY_TOKEN'),
      },
    };
    if (token && this.lines.all.length) {
      out.lines = await Promise.all(this.lines.all.map(async ({ id, label }) => ({
        label,
        ...(await this.graph<object>('GET', `${id}?fields=display_phone_number,verified_name,quality_rating`)
          .catch((e: Error) => ({ id, error: e.message }))),
      })));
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
      wabaId: this.config.get<string>('WHATSAPP_WABA_ID'),
    };
  }

  private async send(from: string | undefined, message: Record<string, unknown>): Promise<{ id: string } | null> {
    const { token } = this.settings();
    const phoneNumberId = from ?? this.lines.main?.id;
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

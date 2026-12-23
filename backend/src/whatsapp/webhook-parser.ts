import { createHmac, timingSafeEqual } from 'crypto';

/** Mensaje entrante ya normalizado, independiente del formato de Meta. */
export interface ParsedMessage {
  waId: string;
  from: string;
  /** Línea nuestra que recibió el mensaje (metadata.phone_number_id). */
  phoneNumberId?: string;
  profileName?: string;
  type: string;
  text?: string;
  latitude?: number;
  longitude?: number;
  address?: string;
  sentAt?: Date;
  raw: unknown;
}

/** Verifica la cabecera X-Hub-Signature-256 con el App Secret de la app de Meta. */
export function isValidSignature(rawBody: Buffer | undefined, header: string | undefined, appSecret: string): boolean {
  if (!rawBody || !header?.startsWith('sha256=')) return false;
  const expected = Buffer.from(createHmac('sha256', appSecret).update(rawBody).digest('hex'));
  const received = Buffer.from(header.slice('sha256='.length));
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/** Extrae los mensajes de un payload del webhook de WhatsApp Cloud API. Los estados de entrega van aparte (parseStatuses). */
export function parseWebhook(body: any): ParsedMessage[] {
  const out: ParsedMessage[] = [];
  if (body?.object !== 'whatsapp_business_account') return out;

  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== 'messages') continue;
      const value = change.value ?? {};
      const names = new Map<string, string>();
      for (const c of value.contacts ?? []) {
        if (c?.wa_id && c?.profile?.name) names.set(c.wa_id, c.profile.name);
      }
      for (const m of value.messages ?? []) {
        if (!m?.id || !m?.from) continue;
        const parsed: ParsedMessage = {
          waId: m.id,
          from: m.from,
          phoneNumberId: value.metadata?.phone_number_id,
          profileName: names.get(m.from),
          type: m.type ?? 'unknown',
          sentAt: m.timestamp ? new Date(Number(m.timestamp) * 1000) : undefined,
          raw: m,
        };
        switch (m.type) {
          case 'text':
            parsed.text = m.text?.body;
            break;
          case 'location':
            parsed.latitude = m.location?.latitude;
            parsed.longitude = m.location?.longitude;
            parsed.address = [m.location?.name, m.location?.address].filter(Boolean).join(', ') || undefined;
            parsed.text = parsed.address;
            break;
          case 'button':
            parsed.text = m.button?.text;
            break;
          case 'interactive':
            parsed.text = m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title;
            break;
          default:
            // audio, imagen, etc.: se guardan crudos; la administradora los ve en la app.
            parsed.text = m[m.type]?.caption;
        }
        out.push(parsed);
      }
    }
  }
  return out;
}

/** Mensaje que la empresa envió a mano desde la app WhatsApp Business (coexistencia). */
export interface ParsedEcho {
  waId: string;
  to: string;
  /** Línea nuestra desde la que se respondió (metadata.phone_number_id). */
  phoneNumberId?: string;
  type: string;
  text?: string;
  sentAt?: Date;
  raw: unknown;
}

/** Extrae los ecos del campo smb_message_echoes del webhook (solo números en coexistencia). */
export function parseEchoes(body: any): ParsedEcho[] {
  const out: ParsedEcho[] = [];
  if (body?.object !== 'whatsapp_business_account') return out;
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== 'smb_message_echoes') continue;
      for (const m of change.value?.message_echoes ?? []) {
        if (!m?.id || !m?.to) continue;
        out.push({
          waId: m.id,
          to: m.to,
          phoneNumberId: change.value?.metadata?.phone_number_id,
          type: m.type ?? 'unknown',
          text: m.type === 'text' ? m.text?.body : m[m.type]?.caption,
          sentAt: m.timestamp ? new Date(Number(m.timestamp) * 1000) : undefined,
          raw: m,
        });
      }
    }
  }
  return out;
}

export type DeliveryState = 'ENVIADO' | 'ENTREGADO' | 'LEIDO' | 'FALLIDO';

const STATUS_MAP: Record<string, DeliveryState> = {
  sent: 'ENVIADO',
  delivered: 'ENTREGADO',
  read: 'LEIDO',
  failed: 'FALLIDO',
};

/** Estado de entrega de un mensaje que enviamos. No guarda el número del destinatario. */
export interface ParsedStatus {
  waId: string;
  status: DeliveryState;
  at?: Date;
  errorCode?: number;
  errorTitle?: string;
}

/** Extrae los estados de entrega (enviado, entregado, leído, fallido) del campo messages. */
export function parseStatuses(body: any): ParsedStatus[] {
  const out: ParsedStatus[] = [];
  if (body?.object !== 'whatsapp_business_account') return out;
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== 'messages') continue;
      for (const s of change.value?.statuses ?? []) {
        const status = STATUS_MAP[s?.status];
        if (!s?.id || !status) continue;
        const error = s.errors?.[0];
        out.push({
          waId: s.id,
          status,
          at: s.timestamp ? new Date(Number(s.timestamp) * 1000) : undefined,
          errorCode: typeof error?.code === 'number' ? error.code : undefined,
          errorTitle: error?.title,
        });
      }
    }
  }
  return out;
}

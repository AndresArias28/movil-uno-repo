import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Un número de WhatsApp de la cooperativa conectado a la Cloud API. */
export interface WhatsappLine {
  /** Phone Number ID de Meta. No es el número de teléfono. */
  id: string;
  /** Nombre con el que la administradora reconoce la línea, ej. "Domicilios". */
  label: string;
}

/**
 * Lee WHATSAPP_LINES ("id:nombre,id:nombre"). Si no está, usa WHATSAPP_PHONE_NUMBER_ID como única línea.
 * Un valor mal escrito impide arrancar: es mejor que perder en silencio los mensajes de una línea.
 */
export function parseLines(raw?: string, singleId?: string): WhatsappLine[] {
  if (!raw?.trim()) return singleId?.trim() ? [{ id: singleId.trim(), label: 'Principal' }] : [];
  const lines = raw.split(',').map((s) => s.trim()).filter(Boolean).map((item, i) => {
    const [id, ...rest] = item.split(':');
    // Sin repetir el valor en el error: alguien pudo escribir ahí un celular (Ley 1581).
    if (!/^\d+$/.test(id.trim())) {
      throw new Error(`WHATSAPP_LINES: la línea ${i + 1} debe ser "PhoneNumberID:Nombre", con el ID solo en números`);
    }
    return { id: id.trim(), label: rest.join(':').trim() || `Línea ${i + 1}` };
  });
  if (new Set(lines.map((l) => l.id)).size !== lines.length) throw new Error('WHATSAPP_LINES: hay un Phone Number ID repetido');
  if (new Set(lines.map((l) => l.label.toLowerCase())).size !== lines.length) throw new Error('WHATSAPP_LINES: hay un nombre repetido');
  return lines;
}

/** Líneas de WhatsApp configuradas. La primera es la principal. */
@Injectable()
export class WhatsappLines {
  readonly all: WhatsappLine[];

  constructor(config: ConfigService) {
    this.all = parseLines(config.get<string>('WHATSAPP_LINES'), config.get<string>('WHATSAPP_PHONE_NUMBER_ID'));
  }

  /** Por la que se responde cuando no se sabe a qué línea escribió el cliente (solicitudes viejas). */
  get main(): WhatsappLine | undefined {
    return this.all[0];
  }

  /** Busca por Phone Number ID o por nombre. */
  find(idOrLabel?: string | null): WhatsappLine | undefined {
    const q = idOrLabel?.trim().toLowerCase();
    return q ? this.all.find((l) => l.id === q || l.label.toLowerCase() === q) : undefined;
  }

  /**
   * Si se atiende lo que llega a ese Phone Number ID. Sin líneas configuradas (desarrollo local)
   * se acepta todo.
   */
  accepts(phoneNumberId?: string): boolean {
    return !this.all.length || !phoneNumberId || this.all.some((l) => l.id === phoneNumberId);
  }

  /** Nombre para mostrar en la app. Con una sola línea no aporta nada, así que devuelve null. */
  labelFor(phoneNumberId?: string | null): string | null {
    return this.all.length > 1 ? this.all.find((l) => l.id === phoneNumberId)?.label ?? null : null;
  }
}

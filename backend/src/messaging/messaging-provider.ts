/**
 * Capa propia de mensajería. El resto del sistema solo conoce esta interfaz,
 * así se puede cambiar de proveedor (Cloud API de Meta, un BSP, otro canal) sin tocar la lógica.
 */
export interface MessagingProvider {
  /**
   * Devuelve el id del mensaje en el proveedor, o null si no se envió (proveedor sin configurar).
   * `from` es el id de la línea que envía; sin él sale por la principal.
   */
  sendText(to: string, body: string, from?: string): Promise<{ id: string } | null>;

  /**
   * Envía una plantilla aprobada. Es la única forma de escribirle a un cliente
   * pasadas 24 horas desde su último mensaje.
   */
  sendTemplate(to: string, template: TemplateMessage, from?: string): Promise<{ id: string } | null>;

  /** Descarga un archivo que mandó el cliente. Null si el proveedor no está configurado; lanza si falla. */
  getMedia(mediaId: string): Promise<MediaFile | null>;
}

export interface MediaFile {
  data: Buffer;
  mimeType: string;
}

export interface TemplateMessage {
  /** Nombre exacto de la plantilla aprobada en Meta, ej. "hello_world". */
  name: string;
  /** Código de idioma con el que se aprobó, ej. "es_CO", "es" o "en_US". */
  language: string;
  /** Valores para {{1}}, {{2}}... del cuerpo, en orden. */
  bodyParams?: string[];
}

export const MESSAGING_PROVIDER = Symbol('MESSAGING_PROVIDER');

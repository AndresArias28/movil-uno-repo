/**
 * Capa propia de mensajería. El resto del sistema solo conoce esta interfaz,
 * así se puede cambiar de proveedor (Cloud API de Meta, un BSP, otro canal) sin tocar la lógica.
 */
export interface MessagingProvider {
  /** Devuelve el id del mensaje en el proveedor, o null si no se envió (proveedor sin configurar). */
  sendText(to: string, body: string): Promise<{ id: string } | null>;
}

export const MESSAGING_PROVIDER = Symbol('MESSAGING_PROVIDER');

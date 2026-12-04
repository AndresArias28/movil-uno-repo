/**
 * Capa propia de mensajería. El resto del sistema solo conoce esta interfaz,
 * así se puede cambiar de proveedor (Cloud API de Meta, un BSP, otro canal) sin tocar la lógica.
 */
export interface MessagingProvider {
  sendText(to: string, body: string): Promise<void>;
}

export const MESSAGING_PROVIDER = Symbol('MESSAGING_PROVIDER');

/**
 * Ley 1581: oculta números de celular (7 o más dígitos seguidos, con o sin +) en textos que
 * van a los registros o a mensajes de error, por ejemplo los que devuelve Meta.
 */
export function maskPhones(text: string): string {
  return text.replace(/\+?\d{7,}/g, '***');
}

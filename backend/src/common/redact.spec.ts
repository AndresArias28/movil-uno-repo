import { maskPhones } from './redact';

describe('maskPhones', () => {
  it('oculta celulares nacionales e internacionales', () => {
    expect(maskPhones('Destinatario 573001234567 y +573001234567 sin WhatsApp')).toBe(
      'Destinatario *** y *** sin WhatsApp',
    );
  });

  it('conserva códigos de error cortos', () => {
    expect(maskPhones('Error 131026: Message undeliverable')).toBe('Error 131026: Message undeliverable');
  });
});

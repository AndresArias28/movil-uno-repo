import { createHmac } from 'crypto';
import { isValidSignature, parseEchoes, parseWebhook } from './webhook-parser';

const payload = (messages: any[]) => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field: 'messages', value: { contacts: [{ wa_id: '573001112233', profile: { name: 'Ana' } }], messages } }] }],
});

describe('parseWebhook', () => {
  it('lee un texto con el nombre de perfil', () => {
    const [m] = parseWebhook(payload([{ id: 'wamid.1', from: '573001112233', type: 'text', timestamp: '1764590000', text: { body: 'Un carro al Centro' } }]));
    expect(m).toMatchObject({ waId: 'wamid.1', from: '573001112233', profileName: 'Ana', type: 'text', text: 'Un carro al Centro' });
    expect(m.sentAt).toEqual(new Date(1764590000 * 1000));
  });

  it('lee una ubicación', () => {
    const [m] = parseWebhook(payload([{ id: 'wamid.2', from: '573001112233', type: 'location', location: { latitude: 2.44, longitude: -76.61, name: 'Parque Caldas' } }]));
    expect(m).toMatchObject({ latitude: 2.44, longitude: -76.61, address: 'Parque Caldas' });
  });

  it('ignora estados de entrega y otros objetos', () => {
    expect(parseWebhook({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { statuses: [{}] } }] }] })).toEqual([]);
    expect(parseWebhook({ object: 'page' })).toEqual([]);
  });
});

describe('isValidSignature', () => {
  const body = Buffer.from('{"a":1}');
  const sig = 'sha256=' + createHmac('sha256', 'secreto').update(body).digest('hex');
  it('acepta la firma correcta', () => expect(isValidSignature(body, sig, 'secreto')).toBe(true));
  it('rechaza firma incorrecta o ausente', () => {
    expect(isValidSignature(body, sig, 'otro')).toBe(false);
    expect(isValidSignature(body, undefined, 'secreto')).toBe(false);
  });
});

describe('parseEchoes', () => {
  it('lee respuestas enviadas desde la app Business e ignora otros campos', () => {
    const body = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [
        { field: 'smb_message_echoes', value: { message_echoes: [{ id: 'wamid.E', from: '573110000000', to: '573001112233', type: 'text', text: { body: 'Listo' } }] } },
        { field: 'messages', value: { messages: [{ id: 'wamid.X', from: '573001112233', type: 'text', text: { body: 'hola' } }] } },
      ] }],
    };
    expect(parseEchoes(body)).toEqual([expect.objectContaining({ waId: 'wamid.E', to: '573001112233', text: 'Listo' })]);
  });
});

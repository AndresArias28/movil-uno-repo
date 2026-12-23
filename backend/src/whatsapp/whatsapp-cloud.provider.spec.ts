import { ConfigService } from '@nestjs/config';
import { WhatsappApiError, WhatsappCloudProvider } from './whatsapp-cloud.provider';
import { WhatsappLines } from './whatsapp-lines';

const PHONE = '573001112233';

function provider(env: Record<string, string | undefined>) {
  const config = { get: (k: string) => env[k] } as unknown as ConfigService;
  return new WhatsappCloudProvider(config, new WhatsappLines(config));
}

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;

describe('WhatsappCloudProvider', () => {
  const env = { WHATSAPP_ACCESS_TOKEN: 'tok', WHATSAPP_PHONE_NUMBER_ID: '111', WHATSAPP_WABA_ID: '222', WHATSAPP_GRAPH_VERSION: 'v26.0' };
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

  it('envía un texto al endpoint del número con el token', async () => {
    fetchMock.mockResolvedValue(ok({ messages: [{ id: 'wamid.T1' }] }));
    await expect(provider(env).sendText(PHONE, 'Hola')).resolves.toEqual({ id: 'wamid.T1' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v26.0/111/messages');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(sentBody()).toEqual({ messaging_product: 'whatsapp', recipient_type: 'individual', to: PHONE, type: 'text', text: { body: 'Hola' } });
  });

  it('envía por la línea indicada y, sin indicarla, por la principal', async () => {
    fetchMock.mockResolvedValue(ok({ messages: [{ id: 'x' }] }));
    const p = provider({ ...env, WHATSAPP_LINES: '111:Principal,333:Domicilios' });
    await p.sendText(PHONE, 'Hola', '333');
    await p.sendTemplate(PHONE, { name: 'hello_world', language: 'en_US' }, '333');
    await p.sendText(PHONE, 'Hola');
    expect(fetchMock.mock.calls.map(([url]) => url.split('/')[4])).toEqual(['333', '333', '111']);
  });

  it('envía una plantilla con sus parámetros', async () => {
    fetchMock.mockResolvedValue(ok({ messages: [{ id: 'wamid.T2' }] }));
    await provider(env).sendTemplate(PHONE, { name: 'servicio_asignado', language: 'es_CO', bodyParams: ['ABC123', 'Rojo'] });
    expect(sentBody().template).toEqual({
      name: 'servicio_asignado',
      language: { code: 'es_CO' },
      components: [{ type: 'body', parameters: [{ type: 'text', text: 'ABC123' }, { type: 'text', text: 'Rojo' }] }],
    });
  });

  it('plantilla sin parámetros no manda components', async () => {
    fetchMock.mockResolvedValue(ok({ messages: [{ id: 'wamid.T3' }] }));
    await provider(env).sendTemplate(PHONE, { name: 'hello_world', language: 'en_US' });
    expect(sentBody().template).toEqual({ name: 'hello_world', language: { code: 'en_US' } });
  });

  it('sin token o sin Phone Number ID no llama a Meta', async () => {
    await expect(provider({ WHATSAPP_PHONE_NUMBER_ID: '111' }).sendText(PHONE, 'Hola')).resolves.toBeNull();
    await expect(provider({ WHATSAPP_ACCESS_TOKEN: 'tok' }).sendTemplate(PHONE, { name: 'x', language: 'es' })).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('usa una versión de la Graph API por defecto', async () => {
    fetchMock.mockResolvedValue(ok({ messages: [{ id: 'x' }] }));
    await provider({ ...env, WHATSAPP_GRAPH_VERSION: undefined }).sendText(PHONE, 'Hola');
    expect(fetchMock.mock.calls[0][0]).toMatch(/^https:\/\/graph\.facebook\.com\/v\d+\.0\/111\/messages$/);
  });

  it('un error de Meta no expone el número del cliente', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: { code: 131030, message: `Recipient phone number +${PHONE} not in allowed list` } }),
    });
    const err = await provider(env).sendText(PHONE, 'Hola').catch((e) => e);
    expect(err).toBeInstanceOf(WhatsappApiError);
    expect(err.code).toBe(131030);
    expect(err.message).toContain('131030');
    expect(err.message).not.toContain(PHONE);
  });

  describe('archivos del cliente', () => {
    const meta = { url: 'https://lookaside.fbsbx.com/x', mime_type: 'audio/ogg; codecs=opus', file_size: 3 };

    it('pide la URL temporal y baja el archivo con el token', async () => {
      fetchMock.mockResolvedValueOnce(ok(meta)).mockResolvedValueOnce(new Response(Buffer.from('ogg')));
      await expect(provider(env).getMedia('987')).resolves.toEqual({ data: Buffer.from('ogg'), mimeType: meta.mime_type });
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['https://graph.facebook.com/v26.0/987', meta.url]);
      expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer tok');
    });

    it('sin token devuelve null y no llama a Meta', async () => {
      await expect(provider({}).getMedia('987')).resolves.toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('no baja archivos más grandes que el tope', async () => {
      fetchMock.mockResolvedValueOnce(ok({ ...meta, file_size: 17 * 1024 * 1024 }));
      await expect(provider(env).getMedia('987')).rejects.toThrow('tamaño');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('lanza si la descarga falla', async () => {
      fetchMock.mockResolvedValueOnce(ok(meta)).mockResolvedValueOnce(new Response(null, { status: 404 }));
      await expect(provider(env).getMedia('987')).rejects.toBeInstanceOf(WhatsappApiError);
    });
  });

  it('estado: informa qué variables faltan y consulta número y plantillas', async () => {
    fetchMock
      .mockResolvedValueOnce(ok({ display_phone_number: '+57 300 000 0000', verified_name: 'Uno Movil', quality_rating: 'GREEN', id: '111' }))
      .mockResolvedValueOnce(ok({ data: [{ name: 'hello_world', language: 'en_US', status: 'APPROVED', id: '9', components: [] }] }));
    const s = await provider(env).status();
    expect(s.configured).toMatchObject({ WHATSAPP_ACCESS_TOKEN: true, WHATSAPP_WABA_ID: true, WHATSAPP_APP_SECRET: false });
    expect(fetchMock.mock.calls[0][0]).toContain('/111?fields=');
    expect(fetchMock.mock.calls[1][0]).toContain('/222/message_templates');
    expect(s.templates).toEqual([{ name: 'hello_world', language: 'en_US', status: 'APPROVED' }]);
  });

  it('estado: el fallo de una línea no oculta las demás', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.includes('/333?') ? { ok: false, status: 400, json: async () => ({ error: { code: 100, message: 'no existe' } }) }
        : ok(url.includes('/111?') ? { verified_name: 'Uno Movil', id: '111' } : { data: [] }));
    const s = await provider({ ...env, WHATSAPP_LINES: '111:Principal,333:Domicilios' }).status();
    expect(s.lines).toEqual([
      { label: 'Principal', id: '111', verified_name: 'Uno Movil' },
      { label: 'Domicilios', id: '333', error: expect.stringContaining('no existe') },
    ]);
  });

  it('estado sin credenciales no llama a Meta', async () => {
    const s = await provider({}).status();
    expect(s).toEqual({ configured: expect.objectContaining({ WHATSAPP_ACCESS_TOKEN: false }) });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

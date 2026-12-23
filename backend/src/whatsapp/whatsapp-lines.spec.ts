import { ConfigService } from '@nestjs/config';
import { parseLines, WhatsappLines } from './whatsapp-lines';

const lines = (env: Record<string, string>) => new WhatsappLines({ get: (k: string) => env[k] } as unknown as ConfigService);

describe('parseLines', () => {
  it('lee varias líneas con su nombre, en orden', () => {
    expect(parseLines(' 111:Principal , 222:Domicilios Norte,')).toEqual([
      { id: '111', label: 'Principal' },
      { id: '222', label: 'Domicilios Norte' },
    ]);
  });

  it('sin nombre le pone uno por su posición', () => {
    expect(parseLines('111,222:')).toEqual([{ id: '111', label: 'Línea 1' }, { id: '222', label: 'Línea 2' }]);
  });

  it('sin WHATSAPP_LINES usa WHATSAPP_PHONE_NUMBER_ID como única línea', () => {
    expect(parseLines('', '111')).toEqual([{ id: '111', label: 'Principal' }]);
    expect(parseLines(undefined, undefined)).toEqual([]);
    expect(parseLines('222:Nueva', '111')).toEqual([{ id: '222', label: 'Nueva' }]);
  });

  it('rechaza valores mal escritos sin repetirlos en el error', () => {
    const bad = () => parseLines('111:Principal,+573001112233:Domicilios');
    expect(bad).toThrow('la línea 2');
    expect(bad).not.toThrow('573001112233');
    expect(() => parseLines('111:A,111:B')).toThrow('repetido');
    expect(() => parseLines('111:A,222:a')).toThrow('repetido');
  });
});

describe('WhatsappLines', () => {
  const two = lines({ WHATSAPP_LINES: '111:Principal,222:Domicilios' });

  it('la primera es la principal y se busca por ID o por nombre', () => {
    expect(two.main?.id).toBe('111');
    expect(two.find('222')?.label).toBe('Domicilios');
    expect(two.find('domicilios')?.id).toBe('222');
    expect(two.find('333')).toBeUndefined();
    expect(two.find(null)).toBeUndefined();
  });

  it('solo acepta las líneas configuradas; sin ninguna, acepta todo', () => {
    expect(two.accepts('222')).toBe(true);
    expect(two.accepts('333')).toBe(false);
    expect(lines({}).accepts('333')).toBe(true);
  });

  it('muestra el nombre solo si hay más de una línea', () => {
    expect(two.labelFor('222')).toBe('Domicilios');
    expect(two.labelFor('333')).toBeNull();
    expect(two.labelFor(null)).toBeNull();
    expect(lines({ WHATSAPP_PHONE_NUMBER_ID: '111' }).labelFor('111')).toBeNull();
  });
});

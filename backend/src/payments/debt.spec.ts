import { debt } from './debt';

describe('mora', () => {
  const createdAt = new Date('2026-10-10T00:00:00Z');
  const now = new Date('2026-12-11T00:00:00Z');
  it('incluye todos los meses sin pagos', () => {
    expect(debt({ createdAt, monthlyFee: 100000, payments: [] }, now)).toEqual({ months: ['2026-10', '2026-11', '2026-12'], amount: 300000, overdue: true });
  });
  it('está al día con todos los meses pagados', () => {
    expect(debt({ createdAt, monthlyFee: 100000, payments: ['10', '11', '12'].map((m) => ({ period: `2026-${m}`, amount: 100000 })) }, now).overdue).toBe(false);
  });
  it('identifica un solo mes pendiente', () => {
    expect(debt({ createdAt, monthlyFee: 100000, payments: ['10', '12'].map((m) => ({ period: `2026-${m}`, amount: 100000 })) }, now)).toEqual({ months: ['2026-11'], amount: 100000, overdue: true });
  });
});

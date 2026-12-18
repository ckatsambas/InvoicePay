import { describe, expect, it } from 'vitest';
import { epcPayload, isValidAFM, isValidIBAN, isValidRF, makeRF } from './finance';
import { findMatch, reconcile, status } from './logic';
import { seed } from './store';

describe('RF codes (ISO 11649)', () => {
  it('matches the standard example', () => {
    expect(makeRF('539007547034')).toBe('RF18539007547034');
  });
  it('creates codes that validate', () => {
    for (const r of ['IP1001', 'IP9999', 'TPY2001']) expect(isValidRF(makeRF(r))).toBe(true);
    expect(isValidRF('RF19539007547034')).toBe(false);
  });
});

describe('IBAN and ΑΦΜ', () => {
  it('validates Greek IBANs', () => {
    expect(isValidIBAN('GR16 0110 1250 0000 0001 2300 695')).toBe(true);
    expect(isValidIBAN('GR16 0110 1250 0000 0001 2300 696')).toBe(false);
  });
  it('validates ΑΦΜ check digits', () => {
    expect(isValidAFM('094312879')).toBe(true);
    expect(isValidAFM('094312878')).toBe(false);
  });
});

describe('EPC QR payload', () => {
  it('puts the RF in the structured field', () => {
    const p = epcPayload({ name: 'Test', iban: 'GR1601101250000000012300695', amount: 12.5, rf: 'RF18539007547034' }).split('\n');
    expect(p[0]).toBe('BCD');
    expect(p[7]).toBe('EUR12.50');
    expect(p[9]).toBe('RF18539007547034');
    expect(p[10]).toBe('');
  });
});

describe('reconciliation', () => {
  it('matches a credit by RF automatically', () => {
    const s = seed();
    const open = s.invoices.find((i) => status(i) !== 'paid')!;
    s.bank.push({ id: 'x1', date: '2026-12-01', amount: 10, payerName: 'X', remittance: `${open.rf} πληρωμή`, bank: 'Eurobank' });
    expect(findMatch(s.bank.at(-1)!, s.invoices, s.customers)?.rule).toBe('RF');
    reconcile(s);
    expect(s.bank.find((t) => t.id === 'x1')?.invoiceId).toBe(open.id);
  });
  it('only suggests when the amount is the sole clue', () => {
    const s = seed();
    const t = s.bank.find((t) => t.id === 't9001')!;
    expect(t.invoiceId).toBeUndefined();
    expect(t.suggestion?.rule).toBe('Ποσό');
  });
});

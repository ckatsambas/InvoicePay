// Payment-reference, IBAN and SEPA QR helpers. Pure functions, unit-tested.

/** Letters to digits as ISO 7064 MOD 97-10 requires (A=10 … Z=35). */
function toDigits(s: string): string {
  return s
    .toUpperCase()
    .split('')
    .map((c) => (c >= 'A' && c <= 'Z' ? String(c.charCodeAt(0) - 55) : c))
    .join('');
}

/** n mod 97 for an arbitrarily long digit string. */
function mod97(digits: string): number {
  let r = 0;
  for (const d of digits) r = (r * 10 + Number(d)) % 97;
  return r;
}

/** ISO 11649 creditor reference (RF code) for an alphanumeric reference. */
export function makeRF(reference: string): string {
  const ref = reference.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 21);
  const check = 98 - mod97(toDigits(ref + 'RF00'));
  return 'RF' + String(check).padStart(2, '0') + ref;
}

export function isValidRF(rf: string): boolean {
  const s = rf.toUpperCase().replace(/\s/g, '');
  if (!/^RF\d{2}[A-Z0-9]{1,21}$/.test(s)) return false;
  return mod97(toDigits(s.slice(4) + s.slice(0, 4))) === 1;
}

export function formatRF(rf: string): string {
  return rf.replace(/(.{4})/g, '$1 ').trim();
}

/** IBAN checksum (ISO 13616); Greek IBANs must also be 27 characters. */
export function isValidIBAN(iban: string): boolean {
  const s = iban.toUpperCase().replace(/\s/g, '');
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  if (s.startsWith('GR') && s.length !== 27) return false;
  return mod97(toDigits(s.slice(4) + s.slice(0, 4))) === 1;
}

export function formatIBAN(iban: string): string {
  return iban.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim();
}

/** Greek tax number (ΑΦΜ) check digit. */
export function isValidAFM(afm: string): boolean {
  if (!/^\d{9}$/.test(afm) || afm === '000000000') return false;
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += Number(afm[i]) * 2 ** (8 - i);
  return (sum % 11) % 10 === Number(afm[8]);
}

/**
 * EPC069-12 "SEPA credit transfer" QR payload, readable by most EU
 * e-banking apps. A structured RF reference goes in the remittance field.
 */
export function epcPayload(p: { name: string; iban: string; amount: number; rf?: string; text?: string; bic?: string }): string {
  return [
    'BCD',
    '002',
    '1',
    'SCT',
    p.bic ?? '',
    p.name.slice(0, 70),
    p.iban.replace(/\s/g, ''),
    'EUR' + p.amount.toFixed(2),
    '',
    p.rf ?? '',
    p.rf ? '' : (p.text ?? '').slice(0, 140),
    '',
  ].join('\n');
}

/** IRIS daily limit for payments to businesses (DIAS, from 15/1/2026). */
export const IRIS_DAILY_LIMIT = 1000;

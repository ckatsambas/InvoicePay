import type { ISODate } from './types';

export const DAY = 86_400_000;

export function today(): ISODate {
  return toISO(new Date());
}

export function toISO(d: Date): ISODate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parse(d: ISODate): Date {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day);
}

export function addDays(d: ISODate, n: number): ISODate {
  const x = parse(d);
  x.setDate(x.getDate() + n);
  return toISO(x);
}

/** Whole days from a to b (b − a). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / DAY);
}

export function fmtDate(d: ISODate): string {
  const x = parse(d);
  return x.toLocaleDateString('el-GR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function fmtShort(d: ISODate): string {
  return parse(d).toLocaleDateString('el-GR', { day: 'numeric', month: 'short' });
}

export const eur = (n: number, digits = 0) =>
  n.toLocaleString('el-GR', { style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits });

export const eur2 = (n: number) => eur(n, 2);

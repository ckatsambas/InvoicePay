import QRCode from 'qrcode';
import { ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { STATUS_LABEL, STATUS_PILL, status } from '../lib/logic';
import type { Invoice } from '../lib/types';

// ---------- hash router ----------

function subscribeHash(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export function useRoute(): string[] {
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash);
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean);
}

export function go(path: string) {
  window.location.hash = '#/' + path;
}

/** Public payment link for an invoice (works from any host/path). */
export function payLink(token: string) {
  return `${window.location.origin}${window.location.pathname}#/pay/${token}`;
}

// ---------- toast ----------

let toastText = '';
const toastListeners = new Set<() => void>();
let timer: number | undefined;

export function toast(text: string) {
  toastText = text;
  toastListeners.forEach((l) => l());
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    toastText = '';
    toastListeners.forEach((l) => l());
  }, 3200);
}

export function Toast() {
  const text = useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toastText,
  );
  return text ? <div className="toast" role="status">{text}</div> : null;
}

// ---------- small pieces ----------

export function Modal(p: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [p]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className={'modal' + (p.wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={p.title}>
        <h2>
          {p.title}
          <button className="x" onClick={p.onClose} aria-label="Κλείσιμο">×</button>
        </h2>
        {p.children}
      </div>
    </div>
  );
}

export function StatusPill({ inv }: { inv: Invoice }) {
  const s = status(inv);
  return <span className={'pill ' + STATUS_PILL[s]}>{STATUS_LABEL[s]}</span>;
}

export function Qr({ text, size = 180 }: { text: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(text, { width: size * 2, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#14213d' } }).then(setSrc);
  }, [text, size]);
  return src ? <img src={src} alt="QR πληρωμής" width={size} height={size} /> : null;
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className={'toggle' + (on ? ' on' : '')} onClick={() => onChange(!on)} aria-pressed={on} aria-label={label} />;
}

export async function copy(text: string, msg = 'Αντιγράφηκε') {
  try {
    await navigator.clipboard.writeText(text);
    toast(msg);
  } catch {
    window.prompt('Αντιγράψτε:', text);
  }
}

// ---------- CSV ----------

export function downloadCSV(name: string, rows: (string | number)[][]) {
  const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Parses ; or , separated text, with quotes. */
export function parseCSV(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const sep = (clean.split('\n')[0].match(/;/g) || []).length >= (clean.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (q) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some((c) => c)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c)) rows.push(row);
  return rows;
}

/** "1.234,50" or "1234.50" → 1234.5 */
export function parseAmount(s: string): number {
  const t = s.replace(/[€\s]/g, '');
  if (/,\d{1,2}$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  return Number(t.replace(/,/g, ''));
}

/** "31/12/2026", "31-12-2026" or "2026-12-31" → ISO */
export function parseDate(s: string): string | undefined {
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return undefined;
}

export function readFile(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = rej;
    r.readAsText(file, 'utf-8');
  });
}

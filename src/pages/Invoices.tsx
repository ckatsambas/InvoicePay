import { useMemo, useRef, useState } from 'react';
import { InvoiceDetail, NewInvoice, PaymentRequest } from '../components/invoice';
import { Modal, StatusPill, parseAmount, parseCSV, parseDate, readFile, toast } from '../components/ui';
import { addDays, eur, eur2, fmtDate, today } from '../lib/dates';
import { isValidAFM, makeRF } from '../lib/finance';
import { PLANS, nextReminder, openAmount, status } from '../lib/logic';
import { getState, newMark, nextId, token, update, useStore } from '../lib/store';
import type { Invoice } from '../lib/types';
import { exportInvoices } from './Dashboard';

type Filter = 'all' | 'open' | 'overdue' | 'paid';

/** Simulates pulling newly issued invoices from myDATA (RequestTransmittedDocs). */
function importFromMyData() {
  const s = getState();
  if (!s.settings.connections.myDATA) return toast('Συνδέστε πρώτα το myDATA στις Ρυθμίσεις');
  const count = 2 + Math.floor(Math.random() * 3);
  update((d) => {
    for (let k = 0; k < count; k++) {
      const c = d.customers[Math.floor(Math.random() * d.customers.length)];
      const n = Math.max(...d.invoices.map((i) => Number(i.number.split('-')[1]) || 0), 1000) + 1;
      d.invoices.push({
        id: nextId(d, 'i'), number: 'ΤΠΥ-' + n, mark: newMark(), customerId: c.id, issueDate: today(),
        dueDate: addDays(today(), [30, 45, 60][k % 3]), amount: Math.round((500 + Math.random() * 4500) / 10) * 10,
        rf: makeRF('IP' + n), token: token(), source: 'myDATA', payments: [], reminders: [],
      });
    }
  }, `Λήψη ${count} νέων τιμολογίων από myDATA`);
  toast(`${count} νέα τιμολόγια από το myDATA`);
}

export default function Invoices() {
  const state = useStore((s) => s);
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [detail, setDetail] = useState<string>();
  const [request, setRequest] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const cname = (id: string) => state.customers.find((c) => c.id === id)?.name ?? '';

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return state.invoices
      .filter((i) => {
        const st = status(i);
        if (filter === 'paid' && st !== 'paid') return false;
        if (filter === 'open' && !(st === 'open' || st === 'partial')) return false;
        if (filter === 'overdue' && st !== 'overdue') return false;
        return !s || i.number.toLowerCase().includes(s) || cname(i.customerId).toLowerCase().includes(s) || i.mark.includes(s);
      })
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate));
  }, [state, filter, q]);

  const count = (f: Filter) => state.invoices.filter((i) => {
    const st = status(i);
    return f === 'all' || (f === 'paid' ? st === 'paid' : f === 'overdue' ? st === 'overdue' : st === 'open' || st === 'partial');
  }).length;
  const ym = today().slice(0, 7);
  const thisMonth = state.invoices.filter((i) => i.issueDate.slice(0, 7) === ym).length;
  const limit = PLANS[state.settings.plan].invoices;
  const inv = (id?: string) => state.invoices.find((i) => i.id === id);

  return (
    <>
      <div className="top">
        <div><h1>Τιμολόγια</h1><div className="sub">{thisMonth} από {limit.toLocaleString('el-GR')} τιμολόγια αυτόν τον μήνα στο πακέτο {PLANS[state.settings.plan].name}</div></div>
        <div className="actions">
          <button className="btn g" onClick={importFromMyData}>↻ Λήψη από myDATA</button>
          <button className="btn g" onClick={() => setImporting(true)}>Εισαγωγή CSV</button>
          <button className="btn g" onClick={() => exportInvoices(rows, cname)}>Εξαγωγή</button>
          <button className="btn" onClick={() => setCreating(true)}>+ Αίτημα πληρωμής</button>
        </div>
      </div>
      <div className="card">
        <div className="top" style={{ marginBottom: 10 }}>
          <div className="tabs" style={{ marginBottom: 0 }}>
            {([['all', 'Όλα'], ['open', 'Εντός προθεσμίας'], ['overdue', 'Ληξιπρόθεσμα'], ['paid', 'Εξοφλημένα']] as [Filter, string][]).map(([f, l]) => (
              <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{l} ({count(f)})</button>
            ))}
          </div>
          <input style={{ maxWidth: 260 }} placeholder="Αναζήτηση πελάτη, αριθμού, ΜΑΡΚ" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Αναζήτηση" />
        </div>
        <table>
          <thead><tr><th>Αριθμός</th><th>Πελάτης</th><th className="hide-sm">Έκδοση</th><th>Λήξη</th><th className="num">Ποσό</th><th className="num">Υπόλοιπο</th><th>Κατάσταση</th><th className="hide-sm">Επόμενη ενέργεια</th></tr></thead>
          <tbody>
            {rows.map((i) => {
              const nx = nextReminder(i, state.steps);
              return (
                <tr key={i.id} className="click" onClick={() => setDetail(i.id)}>
                  <td><b>{i.number}</b>{i.financing && <span className="pill p-w" style={{ marginLeft: 6 }}>χρηματοδότηση</span>}</td>
                  <td>{cname(i.customerId)}</td>
                  <td className="hide-sm">{fmtDate(i.issueDate)}</td>
                  <td>{fmtDate(i.dueDate)}</td>
                  <td className="num">{eur2(i.amount)}</td>
                  <td className="num">{openAmount(i) > 0 ? eur2(openAmount(i)) : '—'}</td>
                  <td><StatusPill inv={i} /></td>
                  <td className="hide-sm note">{openAmount(i) > 0 ? (nx ? `${nx.due ? '⚑ ' : ''}${nx.step.title} · ${fmtDate(nx.date)}` : 'Όλες οι υπενθυμίσεις στάλθηκαν') : ''}</td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={8} className="empty">Δεν βρέθηκαν τιμολόγια.</td></tr>}
          </tbody>
        </table>
        <div className="note" style={{ marginTop: 10 }}>Σύνολο υπολοίπου στη λίστα: {eur(rows.reduce((s, i) => s + openAmount(i), 0))}</div>
      </div>

      {creating && <NewInvoice onClose={() => setCreating(false)} onCreated={(i) => { setCreating(false); setRequest(i.id); }} />}
      {importing && <ImportCSV onClose={() => setImporting(false)} />}
      {inv(detail) && <InvoiceDetail inv={inv(detail)!} onClose={() => setDetail(undefined)} onRequest={() => { setRequest(detail); setDetail(undefined); }} />}
      {inv(request) && <PaymentRequest inv={inv(request)!} onClose={() => setRequest(undefined)} />}
    </>
  );
}

function ImportCSV({ onClose }: { onClose: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const sample = 'Αριθμός;ΑΦΜ;Επωνυμία;Email;Έκδοση;Λήξη;Ποσό\nΤΠΥ-2001;094312879;Δομική Αττικής ΑΕ;logistirio@domiki-attikis.gr;01/12/2026;31/12/2026;1.240,00';

  const run = async (file: File) => {
    const rows = parseCSV(await readFile(file)).slice(1);
    const added: Invoice[] = [];
    const errors: string[] = [];
    update((d) => {
      rows.forEach((r, k) => {
        const [number, afm, name, email, issue, due, amount] = r;
        const iso = parseDate(issue ?? ''), dueIso = parseDate(due ?? ''), amt = parseAmount(amount ?? '');
        if (!number || !iso || !dueIso || !(amt > 0)) return errors.push(`Γραμμή ${k + 2}: ελλιπή στοιχεία`);
        if (!isValidAFM(afm ?? '')) return errors.push(`Γραμμή ${k + 2}: μη έγκυρος ΑΦΜ`);
        if (d.invoices.some((i) => i.number === number)) return errors.push(`Γραμμή ${k + 2}: το ${number} υπάρχει ήδη`);
        let c = d.customers.find((x) => x.afm === afm);
        if (!c) {
          c = { id: nextId(d, 'c'), name: name || afm, afm, email: email || '' };
          d.customers.push(c);
        }
        const inv: Invoice = { id: nextId(d, 'i'), number, mark: newMark(), customerId: c.id, issueDate: iso, dueDate: dueIso, amount: amt, rf: makeRF(number.replace(/[^A-Za-z0-9]/g, '') || 'IP' + d.seq), token: token(), source: 'CSV', payments: [], reminders: [] };
        d.invoices.push(inv);
        added.push(inv);
      });
    }, `Εισαγωγή τιμολογίων από CSV`);
    setMsg(`Προστέθηκαν ${added.length} τιμολόγια.${errors.length ? ' ' + errors.join(' · ') : ''}`);
  };

  return (
    <Modal title="Εισαγωγή τιμολογίων από CSV" onClose={onClose}>
      <p className="note" style={{ marginBottom: 10 }}>Στήλες (με ; ή ,): Αριθμός, ΑΦΜ, Επωνυμία, Email, Έκδοση, Λήξη, Ποσό. Η πρώτη γραμμή είναι επικεφαλίδα.</p>
      <pre className="msg mono" style={{ fontSize: 11, marginBottom: 12 }}>{sample}</pre>
      <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && run(e.target.files[0])} />
      {msg && <div className="okt" style={{ marginTop: 10 }}>{msg}</div>}
      <div className="actions" style={{ marginTop: 14 }}><button className="btn g" onClick={onClose}>Κλείσιμο</button></div>
    </Modal>
  );
}

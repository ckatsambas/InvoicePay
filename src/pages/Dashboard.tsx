import { useMemo, useState } from 'react';
import { InvoiceDetail, NewInvoice, PaymentRequest } from '../components/invoice';
import { StatusPill, downloadCSV, go } from '../components/ui';
import { diffDays, eur, eur2, fmtDate, fmtShort, today } from '../lib/dates';
import { customerStats, financingOffer, forecast, metrics, openAmount, status } from '../lib/logic';
import { useStore } from '../lib/store';
import type { Invoice } from '../lib/types';

export function exportInvoices(invoices: Invoice[], name: (id: string) => string) {
  downloadCSV(`invoicepay-timologia-${today()}.csv`, [
    ['Αριθμός', 'ΜΑΡΚ', 'Πελάτης', 'Έκδοση', 'Λήξη', 'Ποσό', 'Υπόλοιπο', 'Κατάσταση', 'RF'],
    ...invoices.map((i) => [i.number, i.mark, name(i.customerId), i.issueDate, i.dueDate, i.amount.toFixed(2).replace('.', ','), openAmount(i).toFixed(2).replace('.', ','), status(i), i.rf]),
  ]);
}

export default function Dashboard() {
  const state = useStore((s) => s);
  const m = useMemo(() => metrics(state), [state]);
  const weeks = useMemo(() => forecast(state), [state]);
  const [detail, setDetail] = useState<string>();
  const [request, setRequest] = useState<string>();
  const [creating, setCreating] = useState(false);
  const cname = (id: string) => state.customers.find((c) => c.id === id)?.name ?? '';

  const priority = state.invoices
    .filter((i) => openAmount(i) > 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 7);
  const max = Math.max(1, ...weeks.map((w) => w.actual + w.expected));
  const expected4 = weeks.filter((w) => !w.past).reduce((s, w) => s + w.expected, 0);

  // suggestion: the slowest payer with the largest overdue balance
  const worst = state.customers
    .map((c) => ({ c, st: customerStats(c, state.invoices) }))
    .filter((x) => x.st.overdue > 0)
    .sort((a, b) => b.st.overdue - a.st.overdue)[0];
  const financeable = state.invoices.filter((i) => openAmount(i) > 0 && i.dueDate > today() && !i.financing);
  const finSum = financeable.reduce((s, i) => s + financingOffer(i).advance, 0);

  const inv = (id?: string) => state.invoices.find((i) => i.id === id);
  const connected = Object.entries(state.settings.connections).filter(([, v]) => v).map(([k]) => k);

  return (
    <>
      <div className="top">
        <div>
          <h1>Καλημέρα, {state.settings.user} 👋</h1>
          <div className="sub">{state.settings.company} · συνδεδεμένα: {connected.join(', ') || 'καμία σύνδεση'}</div>
        </div>
        <div className="actions">
          <button className="btn g" onClick={() => exportInvoices(state.invoices, cname)}>Εξαγωγή</button>
          <button className="btn" onClick={() => setCreating(true)}>+ Αίτημα πληρωμής</button>
        </div>
      </div>

      <div className="kpis">
        <div className="k"><div className="l">Ανοιχτές απαιτήσεις</div><div className="v">{eur(m.openTotal)}</div>
          <div className={'d' + (m.overdueCount ? ' r' : '')}>{m.openCount} τιμολόγια · {m.overdueCount} ληξιπρόθεσμα</div></div>
        <div className="k"><div className="l">Εισπράχθηκαν (30 ημ.)</div><div className="v">{eur(m.collected30)}</div>
          <div className={'d' + (m.change < 0 ? ' r' : '')}>{m.change >= 0 ? '▲' : '▼'} {Math.abs(Math.round(m.change))}% έναντι προηγ. 30 ημ.</div></div>
        <div className="k"><div className="l">Μέσος χρόνος είσπραξης (DSO)</div><div className="v">{m.dso} ημ.</div>
          <div className={'d' + (m.dso > state.settings.baselineDSO ? ' r' : '')}>{m.dso <= state.settings.baselineDSO ? '▼' : '▲'} από {state.settings.baselineDSO} ημ. πριν το InvoicePay</div></div>
        <div className="k"><div className="l">Αυτόματη συμφωνία</div><div className="v">{m.autoRate}%</div>
          <div className="d">{m.auto} από {m.matchedCount} πληρωμές</div></div>
      </div>

      <div className="row">
        <div className="card">
          <h3>Προς είσπραξη, κατά ημερομηνία λήξης <button className="link" onClick={() => go('invoices')}>Όλα τα τιμολόγια →</button></h3>
          <table>
            <thead><tr><th>Πελάτης</th><th className="hide-sm">Τιμολόγιο</th><th className="num">Υπόλοιπο</th><th>Λήξη</th><th>Κατάσταση</th><th /></tr></thead>
            <tbody>
              {priority.map((i) => (
                <tr key={i.id} className="click" onClick={() => setDetail(i.id)}>
                  <td>{cname(i.customerId)}</td>
                  <td className="hide-sm">{i.number}</td>
                  <td className="num">{eur2(openAmount(i))}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{fmtDate(i.dueDate)}{i.dueDate < today() && <span className="note"> · {diffDays(i.dueDate, today())} ημ.</span>}</td>
                  <td><StatusPill inv={i} /></td>
                  <td><button className="link" onClick={(e) => { e.stopPropagation(); setRequest(i.id); }}>Αίτημα</button></td>
                </tr>
              ))}
              {priority.length === 0 && <tr><td colSpan={6} className="empty">Δεν υπάρχουν ανοιχτά τιμολόγια 🎉</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h3>Πρόβλεψη εισπράξεων ανά εβδομάδα</h3>
          <div className="bars">
            {weeks.map((w) => {
              const total = w.actual + w.expected;
              return (
                <div key={w.week} className="stack" style={{ height: `${(total / max) * 100}%` }} title={`Εισπράχθηκαν ${eur(w.actual)} · αναμενόμενα ${eur(w.expected)}`}>
                  <span>{total ? '€' + (total / 1000).toLocaleString('el-GR', { maximumFractionDigits: 1 }) + 'k' : ''}</span>
                  {w.expected > 0 && <div className="b f" style={{ flex: w.expected }} />}
                  {w.actual > 0 && <div className="b" style={{ flex: w.actual }} />}
                </div>
              );
            })}
          </div>
          <div className="lab">{weeks.map((w, k) => <span key={w.week}>{k === 2 ? 'Τώρα' : fmtShort(w.week)}</span>)}</div>
          <div className="legend"><span><i />Εισπράχθηκαν</span><span><i className="f" />Αναμενόμενα</span></div>
          <div className="ai">
            <span className="tag">Πρόταση · δημιουργήθηκε αυτόματα</span>
            {worst ? (
              <>Ο πελάτης <b>{worst.c.name}</b> πληρώνει κατά μέσο όρο {Math.round(worst.st.avgDelay)} ημέρες μετά τη λήξη και χρωστά {eur(worst.st.overdue)} ληξιπρόθεσμα. </>
            ) : <>Δεν υπάρχουν ληξιπρόθεσμα υπόλοιπα. </>}
            Τις επόμενες 4 εβδομάδες αναμένονται {eur(expected4)}.{' '}
            {finSum > 0 && <>Αν χρειάζεστε ρευστότητα νωρίτερα, μπορείτε να χρηματοδοτήσετε τιμολόγια έως {eur(finSum)}. <button className="link" onClick={() => go('financing')}>Δείτε προσφορά →</button></>}
          </div>
        </div>
      </div>

      <div className="card">
        <h3>Πρόσφατη δραστηριότητα</h3>
        <table><tbody>
          {state.activity.slice(0, 6).map((a, k) => <tr key={k}><td style={{ width: 150 }} className="note">{new Date(a.date).toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' })}</td><td>{a.text}</td></tr>)}
        </tbody></table>
      </div>

      {creating && <NewInvoice onClose={() => setCreating(false)} onCreated={(i) => { setCreating(false); setRequest(i.id); }} />}
      {inv(detail) && <InvoiceDetail inv={inv(detail)!} onClose={() => setDetail(undefined)} onRequest={() => { setRequest(detail); setDetail(undefined); }} />}
      {inv(request) && <PaymentRequest inv={inv(request)!} onClose={() => setRequest(undefined)} />}
    </>
  );
}

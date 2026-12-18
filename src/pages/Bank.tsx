import { useMemo, useState } from 'react';
import { Modal, parseAmount, parseCSV, parseDate, readFile, toast } from '../components/ui';
import { eur2, fmtDate, today } from '../lib/dates';
import { applyMatch, metrics, openAmount, reconcile } from '../lib/logic';
import { BANKS, getState, nextId, update, upper, useStore } from '../lib/store';

type Filter = 'all' | 'auto' | 'review' | 'none';

/** Simulates reading new credits through an account-information (AIS) connection. */
function fetchFromBanks() {
  const s = getState();
  const banks = BANKS.filter((b) => s.settings.connections[b]);
  if (!banks.length) return toast('Συνδέστε πρώτα μια τράπεζα στις Ρυθμίσεις');
  const open = s.invoices.filter((i) => openAmount(i) > 0).sort(() => Math.random() - 0.5).slice(0, 3);
  let result = { matched: 0, suggested: 0 };
  update((d) => {
    open.forEach((inv, k) => {
      const c = d.customers.find((x) => x.id === inv.customerId)!;
      // one pays via our link (RF), one writes the invoice number, one only the amount
      const remittance = k === 0 ? `${inv.rf} ΠΛΗΡΩΜΗ ΜΕΣΩ INVOICEPAY` : k === 1 ? `ΕΞΟΦΛ. ${inv.number}` : 'ΠΛΗΡΩΜΗ ΠΡΟΜΗΘΕΥΤΗ';
      d.bank.unshift({ id: nextId(d, 't'), date: today(), amount: openAmount(inv), payerName: upper(c.name), remittance, bank: banks[k % banks.length] });
    });
    result = reconcile(d);
  }, `Λήψη ${open.length} νέων κινήσεων από ${banks.join(', ')}`);
  toast(`${open.length} νέες κινήσεις · ${result.matched} συμφωνήθηκαν αυτόματα`);
}

export default function Bank() {
  const state = useStore((s) => s);
  const m = useMemo(() => metrics(state), [state]);
  const [filter, setFilter] = useState<Filter>('all');
  const [importing, setImporting] = useState(false);
  const [manual, setManual] = useState<string>();
  const inv = (id?: string) => state.invoices.find((i) => i.id === id);
  const cname = (id?: string) => state.customers.find((c) => c.id === inv(id)?.customerId)?.name ?? '';

  const rows = state.bank.filter((t) =>
    filter === 'all' ? true : filter === 'auto' ? t.invoiceId && t.auto : filter === 'review' ? !t.invoiceId && t.suggestion : !t.invoiceId && !t.suggestion,
  );
  const unmatched = state.bank.filter((t) => !t.invoiceId);

  return (
    <>
      <div className="top">
        <div><h1>Συμφωνία τράπεζας</h1><div className="sub">Κάθε πίστωση αντιστοιχίζεται στο τιμολόγιό της: με κωδικό RF, αριθμό/ΜΑΡΚ, ή ποσό και ΑΦΜ</div></div>
        <div className="actions">
          <button className="btn g" onClick={() => setImporting(true)}>Εισαγωγή αντιγράφου (CSV)</button>
          <button className="btn g" onClick={() => { let r = { matched: 0, suggested: 0 }; update((d) => { r = reconcile(d); }); toast(`${r.matched} νέες αντιστοιχίσεις · ${r.suggested} προτάσεις`); }}>Εκτέλεση συμφωνίας</button>
          <button className="btn" onClick={fetchFromBanks}>↻ Λήψη κινήσεων</button>
        </div>
      </div>
      <div className="kpis">
        <div className="k"><div className="l">Αυτόματη συμφωνία</div><div className="v">{m.autoRate}%</div><div className="d">{m.auto} από {m.matchedCount} πληρωμές</div></div>
        <div className="k"><div className="l">Θέλουν επιβεβαίωση</div><div className="v">{unmatched.filter((t) => t.suggestion).length}</div><div className="d">πρόταση με βάση μόνο το ποσό</div></div>
        <div className="k"><div className="l">Χωρίς αντιστοίχιση</div><div className="v">{unmatched.filter((t) => !t.suggestion).length}</div><div className={'d' + (unmatched.length ? ' r' : '')}>{unmatched.length ? 'χειροκίνητος έλεγχος' : 'όλα εντάξει'}</div></div>
        <div className="k"><div className="l">Συνδεδεμένες τράπεζες</div><div className="v">{BANKS.filter((b) => state.settings.connections[b]).length}/{BANKS.length}</div><div className="d">μέσω παρόχου AIS (PSD2)</div></div>
      </div>
      <div className="card">
        <div className="tabs">
          {([['all', 'Όλες'], ['auto', 'Αυτόματα'], ['review', 'Για επιβεβαίωση'], ['none', 'Χωρίς αντιστοίχιση']] as [Filter, string][]).map(([f, l]) => (
            <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{l}</button>
          ))}
        </div>
        <table>
          <thead><tr><th>Ημ/νία</th><th>Τράπεζα</th><th>Εντολέας</th><th className="hide-sm">Αιτιολογία</th><th className="num">Ποσό</th><th>Αντιστοίχιση</th><th /></tr></thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td>{fmtDate(t.date)}</td>
                <td>{t.bank}</td>
                <td>{t.payerName}</td>
                <td className="hide-sm mono">{t.remittance}</td>
                <td className="num">{eur2(t.amount)}</td>
                <td>
                  {t.invoiceId ? (
                    <><b>{inv(t.invoiceId)?.number}</b> <span className="note">{cname(t.invoiceId)}</span><br />
                      <span className={'pill ' + (t.auto ? 'p-ok' : 'p-n')}>{t.auto ? 'αυτόματα' : 'χειροκίνητα'} · {t.rule}</span></>
                  ) : t.suggestion ? (
                    <><span className="pill p-w">πρόταση {t.suggestion.confidence}%</span> {inv(t.suggestion.invoiceId)?.number} <span className="note">{cname(t.suggestion.invoiceId)}</span></>
                  ) : <span className="pill p-r">χωρίς αντιστοίχιση</span>}
                </td>
                <td className="num">
                  {!t.invoiceId && t.suggestion && <button className="btn sm ok" onClick={() => update((d) => applyMatch(d, t.id, t.suggestion!.invoiceId, t.suggestion!.rule, t.suggestion!.confidence, false), `Επιβεβαίωση αντιστοίχισης ${eur2(t.amount)}`)}>Επιβεβαίωση</button>}{' '}
                  {!t.invoiceId && <button className="btn sm g" onClick={() => setManual(t.id)}>Επιλογή…</button>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="empty">Καμία κίνηση.</td></tr>}
          </tbody>
        </table>
      </div>
      {importing && <ImportStatement onClose={() => setImporting(false)} />}
      {manual && <ManualMatch txId={manual} onClose={() => setManual(undefined)} />}
    </>
  );
}

function ManualMatch({ txId, onClose }: { txId: string; onClose: () => void }) {
  const state = useStore((s) => s);
  const tx = state.bank.find((t) => t.id === txId)!;
  const open = state.invoices.filter((i) => openAmount(i) > 0).sort((a, b) => Math.abs(openAmount(a) - tx.amount) - Math.abs(openAmount(b) - tx.amount));
  return (
    <Modal title={`Αντιστοίχιση ${eur2(tx.amount)} · ${tx.payerName}`} onClose={onClose}>
      <p className="note" style={{ marginBottom: 10 }}>Τα ανοιχτά τιμολόγια ταξινομούνται κατά το πόσο κοντά είναι το υπόλοιπό τους στο ποσό της πίστωσης.</p>
      <table><tbody>
        {open.slice(0, 10).map((i) => (
          <tr key={i.id}>
            <td><b>{i.number}</b></td><td>{state.customers.find((c) => c.id === i.customerId)?.name}</td><td className="num">{eur2(openAmount(i))}</td>
            <td className="num"><button className="btn sm" onClick={() => { update((d) => applyMatch(d, txId, i.id, 'Χειροκίνητα', 100, false), `Χειροκίνητη αντιστοίχιση σε ${i.number}`); onClose(); }}>Αντιστοίχιση</button></td>
          </tr>
        ))}
      </tbody></table>
      <div className="actions" style={{ marginTop: 14 }}>
        <button className="btn g" onClick={() => { update((d) => { d.bank = d.bank.filter((t) => t.id !== txId); }, 'Διαγραφή κίνησης που δεν αφορά τιμολόγιο'); onClose(); }}>Δεν αφορά τιμολόγιο (αφαίρεση)</button>
      </div>
    </Modal>
  );
}

function ImportStatement({ onClose }: { onClose: () => void }) {
  const [msg, setMsg] = useState('');
  const [bank, setBank] = useState(BANKS[0]);
  const run = async (file: File) => {
    const rows = parseCSV(await readFile(file)).slice(1);
    let added = 0;
    let r = { matched: 0, suggested: 0 };
    update((d) => {
      for (const [date, amount, payer, desc] of rows) {
        const iso = parseDate(date ?? ''), amt = parseAmount(amount ?? '');
        if (!iso || !(amt > 0)) continue; // only credits are relevant
        d.bank.unshift({ id: nextId(d, 't'), date: iso, amount: amt, payerName: payer ?? '', remittance: desc ?? '', bank });
        added++;
      }
      d.bank.sort((a, b) => b.date.localeCompare(a.date));
      r = reconcile(d);
    }, `Εισαγωγή αντιγράφου κίνησης ${bank}`);
    setMsg(`Προστέθηκαν ${added} πιστώσεις · ${r.matched} συμφωνήθηκαν αυτόματα · ${r.suggested} προτάσεις.`);
  };
  return (
    <Modal title="Εισαγωγή αντιγράφου κίνησης λογαριασμού" onClose={onClose}>
      <p className="note" style={{ marginBottom: 10 }}>Στήλες: Ημερομηνία, Ποσό, Εντολέας, Αιτιολογία. Οι χρεώσεις (αρνητικά ποσά) αγνοούνται.</p>
      <pre className="msg mono" style={{ fontSize: 11, marginBottom: 12 }}>{'Ημερομηνία;Ποσό;Εντολέας;Αιτιολογία\n18/12/2026;1.240,00;ΔΟΜΙΚΗ ΑΤΤΙΚΗΣ ΑΕ;RF18IP1001 ΠΛΗΡΩΜΗ'}</pre>
      <label className="f">Τράπεζα<select value={bank} onChange={(e) => setBank(e.target.value)}>{BANKS.map((b) => <option key={b}>{b}</option>)}</select></label>
      <input type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && run(e.target.files[0])} />
      {msg && <div className="okt" style={{ marginTop: 10 }}>{msg}</div>}
      <div className="actions" style={{ marginTop: 14 }}><button className="btn g" onClick={onClose}>Κλείσιμο</button></div>
    </Modal>
  );
}

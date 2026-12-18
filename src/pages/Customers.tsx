import { useMemo, useState } from 'react';
import { Modal, toast } from '../components/ui';
import { eur } from '../lib/dates';
import { isValidAFM } from '../lib/finance';
import { SCORE_PILL, customerStats } from '../lib/logic';
import { nextId, update, useStore } from '../lib/store';

const SCORE_TEXT: Record<string, string> = { A: 'πληρώνει στην ώρα του', B: 'μικρές καθυστερήσεις', Γ: 'συχνές καθυστερήσεις', Δ: 'υψηλός κίνδυνος' };

export default function Customers() {
  const state = useStore((s) => s);
  const [adding, setAdding] = useState(false);
  const rows = useMemo(
    () => state.customers.map((c) => ({ c, st: customerStats(c, state.invoices) })).sort((a, b) => b.st.open - a.st.open),
    [state],
  );
  return (
    <>
      <div className="top">
        <div><h1>Πελάτες & βαθμολογία</h1><div className="sub">Η βαθμολογία βγαίνει από τις πραγματικές ημέρες καθυστέρησης κάθε πελάτη και προσαρμόζει το ύφος των υπενθυμίσεων</div></div>
        <div className="actions"><button className="btn" onClick={() => setAdding(true)}>+ Νέος πελάτης</button></div>
      </div>
      <div className="card">
        <table>
          <thead><tr><th>Πελάτης</th><th className="hide-sm">ΑΦΜ</th><th className="hide-sm">Email</th><th className="num">Τιμολόγια</th><th className="num">Μέση καθυστέρηση</th><th className="num">Ανοιχτό</th><th className="num">Ληξιπρόθεσμο</th><th>Βαθμολογία</th></tr></thead>
          <tbody>
            {rows.map(({ c, st }) => (
              <tr key={c.id}>
                <td><b>{c.name}</b></td>
                <td className="hide-sm mono">{c.afm}</td>
                <td className="hide-sm">{c.email}</td>
                <td className="num">{st.invoices}</td>
                <td className="num">{st.paid ? `${Math.round(st.avgDelay)} ημ.` : '—'}</td>
                <td className="num">{eur(st.open)}</td>
                <td className="num" style={{ color: st.overdue ? 'var(--bad)' : undefined }}>{st.overdue ? eur(st.overdue) : '—'}</td>
                <td><span className={'pill ' + SCORE_PILL[st.score]}>{st.score} · {SCORE_TEXT[st.score]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="note" style={{ marginTop: 10 }}>A: πληρώνει έως τη λήξη · B: έως 10 ημέρες μετά · Γ: έως 30 · Δ: πάνω από 30 ημέρες.</div>
      </div>
      {adding && <AddCustomer onClose={() => setAdding(false)} />}
    </>
  );
}

function AddCustomer({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ name: '', afm: '', email: '' });
  const [err, setErr] = useState('');
  const save = () => {
    if (!f.name || !f.email) return setErr('Συμπληρώστε επωνυμία και email.');
    if (!isValidAFM(f.afm)) return setErr('Μη έγκυρος ΑΦΜ (9 ψηφία, λάθος ψηφίο ελέγχου).');
    update((d) => { d.customers.push({ id: nextId(d, 'c'), ...f }); }, `Νέος πελάτης ${f.name}`);
    toast('Ο πελάτης προστέθηκε');
    onClose();
  };
  return (
    <Modal title="Νέος πελάτης" onClose={onClose}>
      <label className="f">Επωνυμία<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label className="f">ΑΦΜ<input value={f.afm} onChange={(e) => setF({ ...f, afm: e.target.value.trim() })} inputMode="numeric" /></label>
      <label className="f">Email πληρωμών<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      {err && <div className="err" style={{ marginBottom: 10 }}>{err}</div>}
      <div className="actions"><button className="btn" onClick={save}>Αποθήκευση</button><button className="btn g" onClick={onClose}>Άκυρο</button></div>
    </Modal>
  );
}

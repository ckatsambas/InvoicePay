import { useState } from 'react';
import { toast } from '../components/ui';
import { eur2, fmtDate, today } from '../lib/dates';
import { financingOffer, openAmount } from '../lib/logic';
import { update, useStore } from '../lib/store';

export default function Financing() {
  const state = useStore((s) => s);
  const eligible = state.invoices.filter((i) => openAmount(i) > 0 && i.dueDate > today() && !i.financing).sort((a, b) => b.amount - a.amount);
  const requested = state.invoices.filter((i) => i.financing);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const chosen = eligible.filter((i) => sel.has(i.id));
  const offer = chosen.reduce((s, i) => { const o = financingOffer(i); return { advance: s.advance + o.advance, fee: s.fee + o.fee }; }, { advance: 0, fee: 0 });
  const cname = (id: string) => state.customers.find((c) => c.id === id)?.name;

  const submit = () => {
    update((d) => {
      for (const inv of d.invoices.filter((i) => sel.has(i.id))) {
        const o = financingOffer(inv);
        inv.financing = { requestedOn: today(), advance: o.advance, fee: o.fee, status: 'Σε αξιολόγηση' };
      }
    }, `Αίτημα χρηματοδότησης για ${chosen.length} τιμολόγια (${eur2(offer.advance)})`);
    setSel(new Set());
    toast('Το αίτημα στάλθηκε στον συνεργάτη factoring');
  };

  return (
    <>
      <div className="top">
        <div><h1>Χρηματοδότηση τιμολογίων</h1><div className="sub">Πάρτε τα χρήματα τώρα· ο πελάτης σας πληρώνει κανονικά στη λήξη</div></div>
      </div>
      <div className="row">
        <div className="card">
          <h3>Τιμολόγια που μπορούν να χρηματοδοτηθούν</h3>
          <table>
            <thead><tr><th /><th>Τιμολόγιο</th><th>Πελάτης</th><th>Λήξη</th><th className="num">Υπόλοιπο</th><th className="num">Προκαταβολή</th><th className="num">Κόστος</th></tr></thead>
            <tbody>
              {eligible.map((i) => {
                const o = financingOffer(i);
                return (
                  <tr key={i.id} className="click" onClick={() => { const n = new Set(sel); n.has(i.id) ? n.delete(i.id) : n.add(i.id); setSel(n); }}>
                    <td><input type="checkbox" checked={sel.has(i.id)} readOnly style={{ width: 'auto' }} aria-label={'Επιλογή ' + i.number} /></td>
                    <td>{i.number}</td><td>{cname(i.customerId)}</td><td>{fmtDate(i.dueDate)} <span className="note">({o.days} ημ.)</span></td>
                    <td className="num">{eur2(openAmount(i))}</td><td className="num">{eur2(o.advance)}</td><td className="num">{eur2(o.fee)}</td>
                  </tr>
                );
              })}
              {eligible.length === 0 && <tr><td colSpan={7} className="empty">Δεν υπάρχουν τιμολόγια εντός προθεσμίας.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h3>Ενδεικτική προσφορά</h3>
          <div className="kv" style={{ gridTemplateColumns: '1fr auto' }}>
            <span>Επιλεγμένα τιμολόγια</span><b>{chosen.length}</b>
            <span>Προκαταβολή (90%)</span><b>{eur2(offer.advance)}</b>
            <span>Εκτιμώμενο κόστος</span><b>{eur2(offer.fee)}</b>
          </div>
          <button className="btn" disabled={!chosen.length} onClick={submit}>Αίτημα σε συνεργάτη factoring</button>
          <div className="ai">
            <span className="tag">Πώς υπολογίζεται</span>
            Προκαταβολή 90% του υπολοίπου, κόστος 1,2% ανά 30 ημέρες έως τη λήξη (ελάχιστο 1%). Η τελική τιμή δίνεται από τον συνεργάτη factoring. Το InvoicePay δεν δανείζει· παραπέμπει το αίτημα.
          </div>
        </div>
      </div>
      <div className="card">
        <h3>Αιτήματα</h3>
        <table>
          <thead><tr><th>Ημ/νία</th><th>Τιμολόγιο</th><th>Πελάτης</th><th className="num">Προκαταβολή</th><th className="num">Κόστος</th><th>Κατάσταση</th></tr></thead>
          <tbody>
            {requested.map((i) => (
              <tr key={i.id}>
                <td>{fmtDate(i.financing!.requestedOn)}</td><td>{i.number}</td><td>{cname(i.customerId)}</td>
                <td className="num">{eur2(i.financing!.advance)}</td><td className="num">{eur2(i.financing!.fee)}</td>
                <td><span className="pill p-w">{i.financing!.status}</span></td>
              </tr>
            ))}
            {requested.length === 0 && <tr><td colSpan={6} className="empty">Δεν έχουν γίνει αιτήματα.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

import { useState } from 'react';
import { Toggle, downloadCSV, toast } from '../components/ui';
import { eur2, today } from '../lib/dates';
import { formatIBAN, isValidAFM, isValidIBAN } from '../lib/finance';
import { PLANS, TX_FEE, monthlyUsage } from '../lib/logic';
import { BANKS, resetDemo, update, useStore } from '../lib/store';
import type { PlanId } from '../lib/types';

export default function Settings() {
  const state = useStore((s) => s);
  const s = state.settings;
  const [f, setF] = useState({ company: s.company, user: s.user, afm: s.afm, iban: formatIBAN(s.iban), ibanHolder: s.ibanHolder, bic: s.bic, email: s.email });
  const [acc, setAcc] = useState(s.accountantEmail ?? '');
  const ibanOk = isValidIBAN(f.iban);
  const afmOk = isValidAFM(f.afm);
  // Verification of Payee: the account holder must match the company name shown to payers
  const vop = f.ibanHolder.trim().toLowerCase() === f.company.trim().toLowerCase();
  const usage = monthlyUsage(state);
  const plan = PLANS[s.plan];

  const save = () => {
    if (!ibanOk || !afmOk) return toast('Διορθώστε IBAN και ΑΦΜ');
    update((d) => Object.assign(d.settings, { ...f, iban: f.iban.replace(/\s/g, '').toUpperCase() }), 'Ενημέρωση στοιχείων εταιρείας');
    toast('Αποθηκεύτηκε');
  };

  const exportForAccountant = () => {
    const name = (id?: string) => state.customers.find((c) => c.id === state.invoices.find((i) => i.id === id)?.customerId)?.name ?? '';
    const number = (id?: string) => state.invoices.find((i) => i.id === id)?.number ?? '';
    downloadCSV(`invoicepay-eispraxeis-${today()}.csv`, [
      ['Ημερομηνία', 'Τράπεζα', 'Εντολέας', 'Ποσό', 'Τιμολόγιο', 'Πελάτης', 'Τρόπος συμφωνίας'],
      ...state.bank.filter((t) => t.invoiceId).map((t) => [t.date, t.bank, t.payerName, t.amount.toFixed(2).replace('.', ','), number(t.invoiceId), name(t.invoiceId), t.auto ? 'αυτόματα · ' + t.rule : 'χειροκίνητα']),
    ]);
  };

  return (
    <>
      <div className="top"><div><h1>Ρυθμίσεις & συνδέσεις</h1><div className="sub">Στοιχεία εταιρείας, συνδέσεις, πακέτο και πρόσβαση λογιστή</div></div></div>
      <div className="row even">
        <div className="card">
          <h3>Στοιχεία εταιρείας</h3>
          <div className="grid2">
            <label className="f">Επωνυμία<input value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></label>
            <label className="f">Όνομα χρήστη<input value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} /></label>
            <label className="f">ΑΦΜ<input value={f.afm} onChange={(e) => setF({ ...f, afm: e.target.value.trim() })} />{!afmOk && <div className="err">Μη έγκυρος ΑΦΜ</div>}</label>
            <label className="f">Email<input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
            <label className="f" style={{ gridColumn: '1 / -1' }}>IBAN είσπραξης<input value={f.iban} onChange={(e) => setF({ ...f, iban: e.target.value })} className="mono" />
              {ibanOk ? <div className="okt">✓ Έγκυρο IBAN (έλεγχος ISO 13616)</div> : <div className="err">Μη έγκυρο IBAN</div>}</label>
            <label className="f">Δικαιούχος λογαριασμού<input value={f.ibanHolder} onChange={(e) => setF({ ...f, ibanHolder: e.target.value })} />
              {vop ? <div className="okt">✓ Ταιριάζει με την επωνυμία (Verification of Payee)</div> : <div className="err">Δεν ταιριάζει με την επωνυμία: ο πληρωτής θα δει προειδοποίηση</div>}</label>
            <label className="f">BIC<input value={f.bic} onChange={(e) => setF({ ...f, bic: e.target.value })} /></label>
          </div>
          <button className="btn" onClick={save}>Αποθήκευση</button>
        </div>
        <div className="card">
          <h3>Συνδέσεις</h3>
          <table><tbody>
            {[['myDATA', 'ΑΑΔΕ · ανάγνωση παραστατικών (REST API)'], ['Elorus', 'Πάροχος ηλεκτρονικής τιμολόγησης'], ...BANKS.map((b) => [b, 'Λογαριασμός μέσω παρόχου PIS/AIS (PSD2)'])].map(([k, d]) => (
              <tr key={k}>
                <td><b>{k}</b><div className="note">{d}</div></td>
                <td className="num"><Toggle on={!!s.connections[k]} label={'Σύνδεση ' + k} onChange={(v) => update((x) => { x.settings.connections[k] = v; }, `${v ? 'Σύνδεση' : 'Αποσύνδεση'} ${k}`)} /></td>
              </tr>
            ))}
          </tbody></table>
          <div className="note" style={{ marginTop: 10 }}>Στην επίδειξη οι συνδέσεις είναι προσομοιωμένες. Στην παραγωγή γίνονται με εξουσιοδότηση του χρήστη στο myDATA και ισχυρή ταυτοποίηση (SCA) στην τράπεζα. Το InvoicePay δεν κρατά ποτέ χρήματα.</div>
        </div>
      </div>
      <div className="row even">
        <div className="card">
          <h3>Πακέτο · {plan.name} {plan.price ? `€${plan.price}/μήνα` : ''}</h3>
          <div className="tabs">
            {(Object.keys(PLANS) as PlanId[]).map((p) => (
              <button key={p} className={s.plan === p ? 'on' : ''} onClick={() => update((x) => { x.settings.plan = p; }, `Αλλαγή πακέτου σε ${PLANS[p].name}`)}>
                {PLANS[p].name} · {PLANS[p].price ? `€${PLANS[p].price}` : 'δωρεάν'}
              </button>
            ))}
          </div>
          <div className="kv" style={{ gridTemplateColumns: '1fr auto' }}>
            <span>Τιμολόγια αυτόν τον μήνα</span><b>{usage.requests} / {plan.invoices.toLocaleString('el-GR')}</b>
            <span>Τράπεζες</span><b>{BANKS.filter((b) => s.connections[b]).length} / {plan.banks > 10 ? 'απεριόριστες' : plan.banks}</b>
            <span>Πληρωμές μέσω τράπεζας (€{TX_FEE.toFixed(2).replace('.', ',')} η καθεμία)</span><b>{usage.bankPayments} · {eur2(usage.fees)}</b>
            <span>Υπενθυμίσεις με AI & πρόβλεψη</span><b>{plan.ai ? 'Ναι' : 'Όχι'}</b>
          </div>
          {usage.requests > plan.invoices && <div className="err">Ξεπεράσατε το όριο του πακέτου· προτείνεται αναβάθμιση.</div>}
        </div>
        <div className="card">
          <h3>Πρόσβαση λογιστή</h3>
          <p className="note" style={{ marginBottom: 10 }}>Ο λογιστής βλέπει τις εισπράξεις και τη συμφωνία τους, χωρίς χειροκίνητη δουλειά. Στο πρόγραμμα συνεργατών λαμβάνει 20% επαναλαμβανόμενη προμήθεια.</p>
          <div className="actions" style={{ marginBottom: 12 }}>
            <input type="email" placeholder="email λογιστή" value={acc} onChange={(e) => setAcc(e.target.value)} style={{ maxWidth: 260 }} aria-label="Email λογιστή" />
            <button className="btn g" onClick={() => {
              if (!/^\S+@\S+\.\S+$/.test(acc)) return toast('Μη έγκυρο email');
              update((x) => { x.settings.accountantEmail = acc; }, `Πρόσκληση λογιστή ${acc}`);
              window.open(`mailto:${acc}?subject=${encodeURIComponent('Πρόσβαση στο InvoicePay – ' + s.company)}&body=${encodeURIComponent('Σας προσκαλούμε να βλέπετε τις εισπράξεις μας στο InvoicePay:\n' + window.location.origin + window.location.pathname)}`, '_blank');
            }}>Πρόσκληση</button>
          </div>
          {s.accountantEmail && <div className="okt" style={{ marginBottom: 12 }}>Έχει πρόσβαση: {s.accountantEmail}</div>}
          <button className="btn g" onClick={exportForAccountant}>Εξαγωγή εισπράξεων για τον λογιστή (CSV)</button>
          <h3 style={{ marginTop: 22 }}>Δεδομένα επίδειξης</h3>
          <button className="btn g" onClick={() => { if (window.confirm('Επαναφορά όλων των δεδομένων επίδειξης;')) { resetDemo(); toast('Έγινε επαναφορά'); } }}>Επαναφορά δεδομένων</button>
        </div>
      </div>
    </>
  );
}

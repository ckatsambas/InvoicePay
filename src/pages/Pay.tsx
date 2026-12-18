import { useState } from 'react';
import { Qr } from '../components/ui';
import { eur2, fmtDate, today } from '../lib/dates';
import { IRIS_DAILY_LIMIT, epcPayload, formatIBAN, formatRF } from '../lib/finance';
import { openAmount, reconcile } from '../lib/logic';
import { BANKS, nextId, update, upper, useStore } from '../lib/store';

type Step = 'home' | 'bank' | 'sca' | 'qr' | 'done';

/** The page the buyer opens from the payment request (no login, mobile first). */
export default function Pay({ token }: { token?: string }) {
  const state = useStore((s) => s);
  const inv = state.invoices.find((i) => i.token === token);
  const [step, setStep] = useState<Step>('home');
  const [bank, setBank] = useState('');

  if (!inv) {
    return (
      <div className="payer"><div className="phone"><div className="mh"><div className="s">InvoicePay</div><div className="amt" style={{ fontSize: 22 }}>Ο σύνδεσμος δεν βρέθηκε</div></div>
        <div className="mb note">Ο σύνδεσμος πληρωμής δεν είναι έγκυρος ή έχει λήξει. Επικοινωνήστε με τον εκδότη του τιμολογίου.</div></div></div>
    );
  }
  const s = state.settings;
  const c = state.customers.find((x) => x.id === inv.customerId)!;
  const amount = openAmount(inv);
  const vop = s.ibanHolder.trim().toLowerCase() === s.company.trim().toLowerCase();
  const qr = epcPayload({ name: s.ibanHolder, iban: s.iban, bic: s.bic, amount, rf: inv.rf });

  const confirm = () => {
    update((d) => {
      d.bank.unshift({ id: nextId(d, 't'), date: today(), amount, payerName: upper(c.name), remittance: `${inv.rf} ΠΛΗΡΩΜΗ ΜΕΣΩ INVOICEPAY`, bank });
      reconcile(d);
    }, `Ο πελάτης ${c.name} πλήρωσε ${eur2(amount)} για ${inv.number} (${bank})`);
    setStep('done');
  };

  return (
    <div className="payer">
      <div className="phone">
        <div className="mh">
          <div className="s">Αίτημα πληρωμής από</div>
          <div style={{ fontWeight: 600, fontSize: 16, marginTop: 2 }}>{s.company}</div>
          <div className="amt">{eur2(amount > 0 ? amount : inv.amount)}</div>
          <div className="s">Τιμολόγιο {inv.number} · λήξη {fmtDate(inv.dueDate)}</div>
        </div>
        <div className="mb">
          {(step === 'done' || amount <= 0) ? (
            <div className="done">
              <div className="ic">✓</div>
              <h2>{step === 'done' ? 'Η πληρωμή ολοκληρώθηκε' : 'Το τιμολόγιο έχει εξοφληθεί'}</h2>
              <p className="note" style={{ margin: '8px 0 16px' }}>
                {step === 'done' ? `Η μεταφορά SEPA Instant από ${bank} πιστώθηκε σε λίγα δευτερόλεπτα. Ο ${s.company} ενημερώθηκε αυτόματα.` : 'Δεν απαιτείται καμία ενέργεια.'}
              </p>
              <a className="pay p2" href="#/">Επιστροφή στην εφαρμογή (επίδειξη)</a>
            </div>
          ) : step === 'home' ? (
            <>
              <div className="inv">
                <div><span>Εκδότης</span><b>{s.company}</b></div>
                <div><span>ΑΦΜ εκδότη</span><span style={{ color: 'inherit' }}>{s.afm}</span></div>
                <div><span>Πελάτης</span><span style={{ color: 'inherit', textAlign: 'right' }}>{c.name}</span></div>
                <div><span>ΜΑΡΚ myDATA</span><span className="mono" style={{ color: 'inherit' }}>{inv.mark}</span></div>
                <div><span>IBAN</span><span className="mono" style={{ color: 'inherit' }}>{formatIBAN(s.iban).slice(0, 14)}…{s.iban.slice(-4)}</span></div>
                <div><span>Κωδικός RF</span><span className="mono" style={{ color: 'inherit' }}>{formatRF(inv.rf)}</span></div>
                <div><span>Δικαιούχος</span>{vop ? <b style={{ color: 'var(--ok)' }}>✓ επαληθευμένος</b> : <b style={{ color: 'var(--bad)' }}>⚠ δεν ταιριάζει</b>}</div>
              </div>
              <button className="pay p1" onClick={() => setStep('bank')}>Πληρωμή με την τράπεζά μου</button>
              <button className="pay p2" onClick={() => setStep('qr')}>Πληρωμή με QR</button>
              <div className="sec">🔒 Η πληρωμή γίνεται από την τράπεζά σας μέσω αδειοδοτημένου παρόχου (PSD2). Το InvoicePay δεν βλέπει τους κωδικούς σας και δεν διαχειρίζεται χρήματα.</div>
            </>
          ) : step === 'bank' ? (
            <>
              <h2>Επιλέξτε τράπεζα</h2>
              <div className="banks">{BANKS.map((b) => <button key={b} onClick={() => { setBank(b); setStep('sca'); }}>{b}</button>)}</div>
              <button className="pay p2" onClick={() => setStep('home')}>Πίσω</button>
            </>
          ) : step === 'sca' ? (
            <>
              <h2>{bank}</h2>
              <p className="note" style={{ margin: '6px 0 12px' }}>Προσομοίωση της σελίδας της τράπεζας. Στην πραγματικότητα συνδέεστε με τους κωδικούς σας και εγκρίνετε με την εφαρμογή της τράπεζας (SCA).</p>
              <div className="inv">
                <div><span>Ποσό</span><b>{eur2(amount)}</b></div>
                <div><span>Δικαιούχος</span><span style={{ color: 'inherit', textAlign: 'right' }}>{s.ibanHolder}</span></div>
                <div><span>Αιτιολογία</span><span className="mono" style={{ color: 'inherit' }}>{inv.rf}</span></div>
                <div><span>Τύπος</span><span style={{ color: 'inherit' }}>Άμεση μεταφορά (SEPA Instant)</span></div>
              </div>
              <button className="pay p1" onClick={confirm}>Έγκριση πληρωμής</button>
              <button className="pay p2" onClick={() => setStep('home')}>Ακύρωση</button>
            </>
          ) : (
            <>
              <h2>Σάρωση από το e-banking</h2>
              <div className="qrbox" style={{ marginTop: 10 }}><Qr text={qr} /></div>
              <div className="sec" style={{ marginBottom: 12 }}>
                QR μεταφοράς SEPA (πρότυπο EPC) με όλα τα στοιχεία συμπληρωμένα.
                {amount > IRIS_DAILY_LIMIT ? ` Για πληρωμές IRIS ισχύει όριο €${IRIS_DAILY_LIMIT.toLocaleString('el-GR')} την ημέρα· για αυτό το ποσό προτιμήστε την πληρωμή με την τράπεζα.` : ''}
              </div>
              <button className="pay p2" onClick={() => setStep('home')}>Πίσω</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

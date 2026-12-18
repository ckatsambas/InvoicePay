import { useState } from 'react';
import { addDays, eur2, fmtDate, today } from '../lib/dates';
import { IRIS_DAILY_LIMIT, epcPayload, formatIBAN, formatRF, isValidAFM, makeRF } from '../lib/finance';
import { customerStats, nextReminder, openAmount, paidAmount, reminderText } from '../lib/logic';
import { ISSUE_STEP, getState, newMark, nextId, token, update, useStore } from '../lib/store';
import type { Customer, Invoice, ReminderStep } from '../lib/types';
import { Modal, Qr, StatusPill, copy, payLink, toast } from './ui';

/** Opens the user's mail app with the reminder text and records that it was sent. */
export function sendReminder(inv: Invoice, step: ReminderStep) {
  const s = getState();
  const c = s.customers.find((x) => x.id === inv.customerId)!;
  const { subject, body } = reminderText({
    inv, customer: c, step, company: s.settings.company, link: payLink(inv.token),
    score: customerStats(c, s.invoices).score, eurFmt: eur2, dateFmt: fmtDate,
  });
  if (step.channel === 'email') {
    window.open(`mailto:${c.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`, '_blank');
  } else {
    copy(body, 'Το κείμενο SMS αντιγράφηκε');
  }
  update((d) => {
    d.invoices.find((i) => i.id === inv.id)!.reminders.push({ stepId: step.id, date: today(), channel: step.channel });
  }, `Υπενθύμιση «${step.title}» για ${inv.number} σε ${c.name}`);
}

export function PaymentRequest({ inv, onClose }: { inv: Invoice; onClose: () => void }) {
  const state = useStore((s) => s);
  const c = state.customers.find((x) => x.id === inv.customerId)!;
  const link = payLink(inv.token);
  const open = openAmount(inv);
  const qr = epcPayload({ name: state.settings.ibanHolder, iban: state.settings.iban, bic: state.settings.bic, amount: open, rf: inv.rf });
  const step = state.steps.find((s) => s.id === ISSUE_STEP)!;
  return (
    <Modal title={`Αίτημα πληρωμής · ${inv.number}`} onClose={onClose} wide>
      <div className="row" style={{ gridTemplateColumns: '1.4fr 1fr' }}>
        <div>
          <div className="kv">
            <span>Πελάτης</span><b>{c.name}</b>
            <span>Υπόλοιπο</span><b>{eur2(open)}</b>
            <span>Λήξη</span><span style={{ color: 'inherit' }}>{fmtDate(inv.dueDate)}</span>
            <span>Κωδικός RF</span><span className="mono" style={{ color: 'inherit' }}>{formatRF(inv.rf)}</span>
            <span>IBAN δικαιούχου</span><span className="mono" style={{ color: 'inherit' }}>{formatIBAN(state.settings.iban)}</span>
          </div>
          <label className="f">Σύνδεσμος πληρωμής<input readOnly value={link} onFocus={(e) => e.target.select()} /></label>
          <div className="actions">
            <button className="btn" onClick={() => { sendReminder(inv, step); onClose(); }}>Αποστολή με email</button>
            <button className="btn g" onClick={() => copy(link, 'Ο σύνδεσμος αντιγράφηκε')}>Αντιγραφή συνδέσμου</button>
            <a className="btn g" href={'#/pay/' + inv.token} target="_blank" rel="noreferrer">Προβολή ως πελάτης</a>
          </div>
        </div>
        <div className="qrbox">
          <Qr text={qr} />
          <div className="note" style={{ marginTop: 6 }}>
            QR μεταφοράς SEPA (πρότυπο EPC) με το RF. {open > IRIS_DAILY_LIMIT
              ? `Το IRIS έχει όριο €${IRIS_DAILY_LIMIT.toLocaleString('el-GR')}/ημέρα· για αυτό το ποσό προτείνεται η πληρωμή με την τράπεζα.`
              : 'Το ποσό είναι εντός του ορίου IRIS (€1.000/ημέρα).'}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function InvoiceDetail({ inv, onClose, onRequest }: { inv: Invoice; onClose: () => void; onRequest: () => void }) {
  const state = useStore((s) => s);
  const c = state.customers.find((x) => x.id === inv.customerId)!;
  const next = nextReminder(inv, state.steps);
  const stepTitle = (id: string) => state.steps.find((s) => s.id === id)?.title ?? id;
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState(String(openAmount(inv)));
  return (
    <Modal title={`Τιμολόγιο ${inv.number}`} onClose={onClose} wide>
      <div className="kv">
        <span>Πελάτης</span><b>{c.name} · ΑΦΜ {c.afm}</b>
        <span>Κατάσταση</span><span><StatusPill inv={inv} /></span>
        <span>Ποσό / εξοφλημένο</span><span style={{ color: 'inherit' }}>{eur2(inv.amount)} / {eur2(paidAmount(inv))}</span>
        <span>Έκδοση → λήξη</span><span style={{ color: 'inherit' }}>{fmtDate(inv.issueDate)} → {fmtDate(inv.dueDate)}</span>
        <span>ΜΑΡΚ myDATA</span><span className="mono" style={{ color: 'inherit' }}>{inv.mark}</span>
        <span>Κωδικός RF</span><span className="mono" style={{ color: 'inherit' }}>{formatRF(inv.rf)}</span>
        <span>Πηγή</span><span style={{ color: 'inherit' }}>{inv.source}</span>
        {inv.financing && (<><span>Χρηματοδότηση</span><span style={{ color: 'inherit' }}>{inv.financing.status} · προκαταβολή {eur2(inv.financing.advance)}</span></>)}
      </div>
      <div className="row even">
        <div className="card">
          <h3>Πληρωμές</h3>
          {inv.payments.length === 0 ? <div className="note">Καμία πληρωμή ακόμη.</div> : (
            <table><tbody>{inv.payments.map((p) => {
              const tx = state.bank.find((t) => t.id === p.txId);
              return <tr key={p.txId}><td>{fmtDate(p.date)}</td><td>{tx?.bank}</td><td className="num">{eur2(p.amount)}</td><td>{tx?.auto ? <span className="pill p-ok">αυτόματα</span> : <span className="pill p-n">χειροκίνητα</span>}</td></tr>;
            })}</tbody></table>
          )}
        </div>
        <div className="card">
          <h3>Υπενθυμίσεις</h3>
          {inv.reminders.length === 0 ? <div className="note">Δεν έχουν σταλεί.</div> : (
            <table><tbody>{inv.reminders.map((r, k) => <tr key={k}><td>{fmtDate(r.date)}</td><td>{stepTitle(r.stepId)}</td><td>{r.channel === 'sms' ? 'SMS' : 'Email'}</td></tr>)}</tbody></table>
          )}
          {next && <div className="note" style={{ marginTop: 8 }}>Επόμενη: {next.step.title} ({fmtDate(next.date)})</div>}
        </div>
      </div>
      {paying && (
        <div className="card">
          <h3>Καταχώριση πληρωμής εκτός InvoicePay (π.χ. μετρητά, επιταγή)</h3>
          <div className="actions">
            <input style={{ maxWidth: 160 }} value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Ποσό" />
            <button className="btn ok" onClick={() => {
              const v = Math.min(Number(amount.replace(',', '.')), openAmount(inv));
              if (!(v > 0)) return toast('Μη έγκυρο ποσό');
              update((d) => {
                const id = nextId(d, 't');
                d.bank.unshift({ id, date: today(), amount: v, payerName: c.name, remittance: `Χειροκίνητη καταχώριση ${inv.number}`, bank: 'Χειροκίνητη', invoiceId: inv.id, rule: 'Χειροκίνητα', confidence: 100, auto: false });
                d.invoices.find((i) => i.id === inv.id)!.payments.push({ txId: id, date: today(), amount: v });
              }, `Καταχωρίστηκε πληρωμή ${eur2(v)} για ${inv.number}`);
              setPaying(false);
            }}>Καταχώριση</button>
          </div>
        </div>
      )}
      <div className="actions">
        {openAmount(inv) > 0 && <button className="btn" onClick={onRequest}>Αίτημα πληρωμής</button>}
        {openAmount(inv) > 0 && next && <button className="btn g" onClick={() => sendReminder(inv, next.step)}>Αποστολή υπενθύμισης</button>}
        {openAmount(inv) > 0 && !paying && <button className="btn g" onClick={() => setPaying(true)}>Καταχώριση πληρωμής</button>}
      </div>
    </Modal>
  );
}

export function NewInvoice({ onClose, onCreated }: { onClose: () => void; onCreated: (inv: Invoice) => void }) {
  const state = useStore((s) => s);
  const [customerId, setCustomerId] = useState(state.customers[0]?.id ?? 'new');
  const [nc, setNc] = useState<Partial<Customer>>({});
  const [amount, setAmount] = useState('');
  const [issue, setIssue] = useState(today());
  const [terms, setTerms] = useState('30');
  const [send, setSend] = useState(true);
  const [err, setErr] = useState('');

  const submit = () => {
    const amt = Number(amount.replace(/\./g, '').replace(',', '.'));
    if (!(amt > 0)) return setErr('Συμπληρώστε ποσό.');
    if (customerId === 'new') {
      if (!nc.name || !nc.email) return setErr('Συμπληρώστε επωνυμία και email του πελάτη.');
      if (!isValidAFM(nc.afm ?? '')) return setErr('Ο ΑΦΜ δεν είναι έγκυρος (9 ψηφία με σωστό ψηφίο ελέγχου).');
    }
    let created: Invoice | undefined;
    update((d) => {
      let cid = customerId;
      if (cid === 'new') {
        cid = nextId(d, 'c');
        d.customers.push({ id: cid, name: nc.name!, afm: nc.afm!, email: nc.email! });
      }
      const n = Math.max(...d.invoices.map((i) => Number(i.number.split('-')[1]) || 0), 1000) + 1;
      created = {
        id: nextId(d, 'i'), number: 'ΤΠΥ-' + n, mark: newMark(), customerId: cid, issueDate: issue,
        dueDate: addDays(issue, Number(terms)), amount: Math.round(amt * 100) / 100, rf: makeRF('IP' + n),
        token: token(), source: 'Χειροκίνητα', payments: [], reminders: [],
      };
      d.invoices.push(created);
    }, `Νέο τιμολόγιο ${amount} €`);
    onCreated(created!);
    if (send) {
      const step = getState().steps.find((s) => s.id === ISSUE_STEP)!;
      sendReminder(getState().invoices.find((i) => i.id === created!.id)!, step);
    }
  };

  return (
    <Modal title="Νέο αίτημα πληρωμής" onClose={onClose}>
      <label className="f">Πελάτης
        <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
          {state.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value="new">+ Νέος πελάτης…</option>
        </select>
      </label>
      {customerId === 'new' && (
        <div className="grid2">
          <label className="f">Επωνυμία<input value={nc.name ?? ''} onChange={(e) => setNc({ ...nc, name: e.target.value })} /></label>
          <label className="f">ΑΦΜ<input value={nc.afm ?? ''} onChange={(e) => setNc({ ...nc, afm: e.target.value.trim() })} inputMode="numeric" /></label>
          <label className="f" style={{ gridColumn: '1 / -1' }}>Email πληρωμών<input type="email" value={nc.email ?? ''} onChange={(e) => setNc({ ...nc, email: e.target.value })} /></label>
        </div>
      )}
      <div className="grid2">
        <label className="f">Ποσό με ΦΠΑ (€)<input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="π.χ. 1.240,00" /></label>
        <label className="f">Ημερομηνία έκδοσης<input type="date" value={issue} onChange={(e) => setIssue(e.target.value)} /></label>
        <label className="f">Όροι πληρωμής
          <select value={terms} onChange={(e) => setTerms(e.target.value)}>
            {['0', '15', '30', '45', '60'].map((t) => <option key={t} value={t}>{t === '0' ? 'Άμεσα' : t + ' ημέρες'}</option>)}
          </select>
        </label>
        <label className="f">Λήξη<input readOnly value={fmtDate(addDays(issue, Number(terms)))} /></label>
      </div>
      <label className="f" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} style={{ width: 'auto' }} />
        Άνοιγμα email με το αίτημα πληρωμής στον πελάτη
      </label>
      <div className="note" style={{ marginBottom: 12 }}>Στην κανονική λειτουργία το τιμολόγιο διαβάζεται αυτόματα από το myDATA ή τον πάροχο τιμολόγησης. Ο κωδικός RF δημιουργείται κατά ISO 11649.</div>
      {err && <div className="err" style={{ marginBottom: 10 }}>{err}</div>}
      <div className="actions"><button className="btn" onClick={submit}>Δημιουργία</button><button className="btn g" onClick={onClose}>Άκυρο</button></div>
    </Modal>
  );
}

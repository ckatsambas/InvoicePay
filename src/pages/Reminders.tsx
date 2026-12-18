import { useMemo, useState } from 'react';
import { sendReminder } from '../components/invoice';
import { Toggle, payLink } from '../components/ui';
import { eur2, fmtDate, today } from '../lib/dates';
import { customerStats, nextReminder, openAmount, reminderText } from '../lib/logic';
import { update, useStore } from '../lib/store';
import type { ReminderStep } from '../lib/types';

const when = (s: ReminderStep) =>
  s.id === 's0' ? 'Ημέρα έκδοσης' : s.offset === 0 ? 'Ημέρα λήξης' : s.offset < 0 ? `${-s.offset} ημέρες πριν τη λήξη` : `${s.offset} ημέρες μετά τη λήξη`;

export default function Reminders() {
  const state = useStore((s) => s);
  const queue = useMemo(
    () =>
      state.invoices
        .map((inv) => ({ inv, nx: nextReminder(inv, state.steps) }))
        .filter((x) => x.nx)
        .sort((a, b) => a.nx!.date.localeCompare(b.nx!.date)),
    [state],
  );
  const dueNow = queue.filter((x) => x.nx!.due);
  const upcoming = queue.filter((x) => !x.nx!.due).slice(0, 8);
  const [preview, setPreview] = useState<{ inv: string; step: string }>();

  const sample = preview
    ? { inv: state.invoices.find((i) => i.id === preview.inv)!, step: state.steps.find((s) => s.id === preview.step)! }
    : dueNow[0]
      ? { inv: dueNow[0].inv, step: dueNow[0].nx!.step }
      : undefined;
  const c = sample && state.customers.find((x) => x.id === sample.inv.customerId)!;
  const text = sample && c && reminderText({
    inv: sample.inv, customer: c, step: sample.step, company: state.settings.company, link: payLink(sample.inv.token),
    score: customerStats(c, state.invoices).score, eurFmt: eur2, dateFmt: fmtDate,
  });

  const setStep = (id: string, patch: Partial<ReminderStep>) =>
    update((d) => Object.assign(d.steps.find((s) => s.id === id)!, patch));

  return (
    <>
      <div className="top">
        <div><h1>Ροή είσπραξης</h1><div className="sub">Ορίζεται μία φορά και εφαρμόζεται σε κάθε νέο τιμολόγιο</div></div>
        <div className="actions"><span className="pill p-ok" style={{ alignSelf: 'center' }}>{state.steps.filter((s) => s.enabled).length} ενεργά βήματα</span></div>
      </div>

      <div className="steps" style={{ marginBottom: 14 }}>
        {state.steps.map((s) => (
          <div key={s.id} className={'st' + (s.enabled ? '' : ' off')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="when">{when(s)}</div>
              <Toggle on={s.enabled} onChange={(v) => setStep(s.id, { enabled: v })} label={'Ενεργό: ' + s.title} />
            </div>
            <b>{s.title}</b>
            {s.id !== 's0' && (
              <label className="note">Ημέρες από τη λήξη
                <input type="number" value={s.offset} onChange={(e) => setStep(s.id, { offset: Number(e.target.value) })} />
              </label>
            )}
            <div>
              <label className="note">Κανάλι
                <select value={s.channel} onChange={(e) => setStep(s.id, { channel: e.target.value as 'email' | 'sms' })}><option value="email">Email</option><option value="sms">SMS</option></select>
              </label>
              <label className="note">Ύφος
                <select value={s.tone} onChange={(e) => setStep(s.id, { tone: e.target.value as ReminderStep['tone'] })}>
                  <option>φιλικό</option><option>ουδέτερο</option><option>αυστηρό</option>
                </select>
              </label>
            </div>
          </div>
        ))}
      </div>

      <div className="row">
        <div className="card">
          <h3>Προς αποστολή σήμερα ({dueNow.length})</h3>
          <table>
            <thead><tr><th>Τιμολόγιο</th><th>Πελάτης</th><th className="num">Υπόλοιπο</th><th>Βήμα</th><th /></tr></thead>
            <tbody>
              {dueNow.map(({ inv, nx }) => (
                <tr key={inv.id}>
                  <td>{inv.number}</td>
                  <td>{state.customers.find((c) => c.id === inv.customerId)?.name}</td>
                  <td className="num">{eur2(openAmount(inv))}</td>
                  <td><button className="link" onClick={() => setPreview({ inv: inv.id, step: nx!.step.id })}>{nx!.step.title}</button></td>
                  <td className="num"><button className="btn sm" onClick={() => sendReminder(inv, nx!.step)}>{nx!.step.channel === 'sms' ? 'Αντιγραφή SMS' : 'Αποστολή'}</button></td>
                </tr>
              ))}
              {dueNow.length === 0 && <tr><td colSpan={5} className="empty">Καμία υπενθύμιση για σήμερα.</td></tr>}
            </tbody>
          </table>
          <h3 style={{ marginTop: 18 }}>Επόμενες</h3>
          <table><tbody>
            {upcoming.map(({ inv, nx }) => (
              <tr key={inv.id}><td>{fmtDate(nx!.date)}</td><td>{inv.number}</td><td>{state.customers.find((c) => c.id === inv.customerId)?.name}</td><td className="note">{nx!.step.title}</td></tr>
            ))}
            {upcoming.length === 0 && <tr><td className="empty">—</td></tr>}
          </tbody></table>
        </div>
        <div className="card">
          <h3>Προεπισκόπηση μηνύματος</h3>
          {text ? (
            <>
              <div className="note" style={{ marginBottom: 8 }}>{sample!.inv.number} · {c!.name} · ύφος: {text.tone} (προσαρμόζεται στη βαθμολογία πληρωμών του πελάτη)</div>
              <div className="msg"><b>{text.subject}</b>{'\n\n'}{text.body}</div>
              <div className="ai"><span className="tag">Διαφάνεια AI Act (άρθρο 50)</span>Κάθε αυτόματο μήνυμα σημειώνεται ως τέτοιο, ώστε ο παραλήπτης να γνωρίζει ότι δεν το έγραψε άνθρωπος.</div>
            </>
          ) : <div className="note">Επιλέξτε μια υπενθύμιση από τη λίστα.</div>}
          <div className="note" style={{ marginTop: 10 }}>Σήμερα: {fmtDate(today())}</div>
        </div>
      </div>
    </>
  );
}

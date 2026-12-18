import { addDays, diffDays, parse, toISO, today } from './dates';
import type { BankTx, Customer, Invoice, MatchRule, ReminderStep, State } from './types';

// ---------- invoice status ----------

export const paidAmount = (inv: Invoice) => inv.payments.reduce((s, p) => s + p.amount, 0);
export const openAmount = (inv: Invoice) => Math.max(0, Math.round((inv.amount - paidAmount(inv)) * 100) / 100);

export type Status = 'paid' | 'partial' | 'open' | 'overdue';

export function status(inv: Invoice, on = today()): Status {
  const open = openAmount(inv);
  if (open <= 0.009) return 'paid';
  if (inv.dueDate < on) return 'overdue';
  return paidAmount(inv) > 0 ? 'partial' : 'open';
}

export const STATUS_LABEL: Record<Status, string> = {
  paid: 'Εξοφλήθηκε',
  partial: 'Μερική πληρωμή',
  open: 'Εντός προθεσμίας',
  overdue: 'Ληξιπρόθεσμο',
};
export const STATUS_PILL: Record<Status, string> = { paid: 'p-ok', partial: 'p-b', open: 'p-b', overdue: 'p-r' };

export function paidOn(inv: Invoice): string | undefined {
  if (openAmount(inv) > 0.009 || inv.payments.length === 0) return undefined;
  return inv.payments.map((p) => p.date).sort().at(-1);
}

// ---------- reconciliation ----------

const norm = (s: string) =>
  s
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9Α-Ω]/g, '');

export interface Match {
  invoiceId: string;
  rule: MatchRule;
  confidence: number;
}

/**
 * Finds the invoice a bank credit pays, in order of certainty:
 * 1. RF code in the remittance text (exact, issued by us)
 * 2. invoice number or myDATA MARK in the text
 * 3. open amount + payer's ΑΦΜ or name
 * 4. a unique open amount (only suggested, a person confirms)
 */
export function findMatch(tx: BankTx, invoices: Invoice[], customers: Customer[]): Match | undefined {
  const open = invoices.filter((i) => openAmount(i) > 0.009);
  const text = norm(tx.remittance);

  const byRF = open.find((i) => text.includes(norm(i.rf)));
  if (byRF) return { invoiceId: byRF.id, rule: 'RF', confidence: 100 };

  const byNo = open.find((i) => text.includes(norm(i.number)) || text.includes(i.mark));
  if (byNo) return { invoiceId: byNo.id, rule: 'Αριθμός/MARK', confidence: 95 };

  const same = open.filter((i) => Math.abs(openAmount(i) - tx.amount) < 0.01);
  const payer = norm(tx.payerName + ' ' + tx.remittance);
  const byParty = same.filter((i) => {
    const c = customers.find((x) => x.id === i.customerId);
    if (!c) return false;
    const firstWord = norm(c.name.split(' ')[0]);
    return payer.includes(c.afm) || (firstWord.length > 3 && payer.includes(firstWord));
  });
  if (byParty.length === 1) return { invoiceId: byParty[0].id, rule: 'Ποσό + ΑΦΜ/επωνυμία', confidence: 85 };

  if (same.length === 1) return { invoiceId: same[0].id, rule: 'Ποσό', confidence: 60 };
  return undefined;
}

/** Applies a match: records the payment on the invoice and links the transaction. */
export function applyMatch(state: State, txId: string, invoiceId: string, rule: MatchRule, confidence: number, auto: boolean) {
  const tx = state.bank.find((t) => t.id === txId);
  const inv = state.invoices.find((i) => i.id === invoiceId);
  if (!tx || !inv) return;
  tx.invoiceId = invoiceId;
  tx.rule = rule;
  tx.confidence = confidence;
  tx.auto = auto;
  tx.suggestion = undefined;
  inv.payments.push({ txId, date: tx.date, amount: Math.min(tx.amount, openAmount(inv)) });
}

/** Runs automatic matching on every unmatched credit. Returns how many were matched. */
export function reconcile(state: State): { matched: number; suggested: number } {
  let matched = 0;
  let suggested = 0;
  for (const tx of state.bank.filter((t) => !t.invoiceId)) {
    const m = findMatch(tx, state.invoices, state.customers);
    if (!m) {
      tx.suggestion = undefined;
      continue;
    }
    if (m.confidence >= 85) {
      applyMatch(state, tx.id, m.invoiceId, m.rule, m.confidence, true);
      matched++;
    } else {
      tx.suggestion = m;
      suggested++;
    }
  }
  return { matched, suggested };
}

// ---------- customers ----------

export function customerStats(c: Customer, invoices: Invoice[]) {
  const mine = invoices.filter((i) => i.customerId === c.id);
  const paid = mine.filter((i) => paidOn(i));
  const delays = paid.map((i) => diffDays(i.dueDate, paidOn(i)!));
  const avgDelay = delays.length ? delays.reduce((a, b) => a + b, 0) / delays.length : 0;
  const open = mine.reduce((s, i) => s + openAmount(i), 0);
  const overdue = mine.filter((i) => status(i) === 'overdue').reduce((s, i) => s + openAmount(i), 0);
  const score = avgDelay <= 0 ? 'A' : avgDelay <= 10 ? 'B' : avgDelay <= 30 ? 'Γ' : 'Δ';
  return { invoices: mine.length, paid: paid.length, avgDelay, open, overdue, score };
}

export const SCORE_PILL: Record<string, string> = { A: 'p-ok', B: 'p-b', Γ: 'p-w', Δ: 'p-r' };

// ---------- dashboard metrics ----------

export function metrics(state: State, on = today()) {
  const inv = state.invoices;
  const openInv = inv.filter((i) => openAmount(i) > 0.009);
  const overdue = openInv.filter((i) => i.dueDate < on);
  const openTotal = openInv.reduce((s, i) => s + openAmount(i), 0);

  const credits = state.bank.filter((t) => t.invoiceId);
  const inWindow = (from: number, to: number) =>
    credits.filter((t) => {
      const d = diffDays(t.date, on);
      return d >= from && d < to;
    }).reduce((s, t) => s + t.amount, 0);
  const collected30 = inWindow(0, 30);
  const prev30 = inWindow(30, 60);
  const change = prev30 > 0 ? ((collected30 - prev30) / prev30) * 100 : 0;

  // DSO = average days from issue to full payment, invoices paid in the last 90 days.
  const recent = inv.filter((i) => {
    const p = paidOn(i);
    return p && diffDays(p, on) <= 90;
  });
  const dso = recent.length
    ? Math.round(recent.reduce((s, i) => s + diffDays(i.issueDate, paidOn(i)!), 0) / recent.length)
    : 0;

  const auto = credits.filter((t) => t.auto).length;
  const autoRate = credits.length ? Math.round((auto / credits.length) * 100) : 0;

  return { openTotal, openCount: openInv.length, overdueCount: overdue.length, overdueTotal: overdue.reduce((s, i) => s + openAmount(i), 0), collected30, change, dso, auto, matchedCount: credits.length, autoRate };
}

/** Weekly inflows: 2 past weeks (actual) + 4 coming weeks (expected from each customer's habits). */
export function forecast(state: State, on = today()) {
  const monday = (d: string) => {
    const x = parse(d);
    const wd = (x.getDay() + 6) % 7;
    x.setDate(x.getDate() - wd);
    return toISO(x);
  };
  const thisWeek = monday(on);
  const weeks = [-2, -1, 0, 1, 2, 3].map((k) => addDays(thisWeek, k * 7));
  const buckets = weeks.map((w) => ({ week: w, actual: 0, expected: 0 }));
  for (const t of state.bank.filter((t) => t.invoiceId)) {
    const b = buckets.find((b) => t.date >= b.week && t.date < addDays(b.week, 7));
    if (b && t.date <= on) b.actual += t.amount;
  }
  for (const i of state.invoices.filter((i) => openAmount(i) > 0.009)) {
    const c = state.customers.find((c) => c.id === i.customerId)!;
    const delay = Math.max(0, Math.round(customerStats(c, state.invoices).avgDelay));
    let exp = addDays(i.dueDate, delay);
    if (exp < on) exp = addDays(on, 3); // late ones: expected soon after a reminder
    const b = buckets.find((b) => exp >= b.week && exp < addDays(b.week, 7));
    if (b) b.expected += openAmount(i);
  }
  return buckets.map((b, k) => ({ ...b, past: k < 2 }));
}

// ---------- reminders ----------

export function nextReminder(inv: Invoice, steps: ReminderStep[], on = today()) {
  if (openAmount(inv) <= 0.009) return undefined;
  const sent = new Set(inv.reminders.map((r) => r.stepId));
  const pending = steps
    .filter((s) => s.enabled && !sent.has(s.id))
    // step s0 is the payment request itself, sent on the issue date
    .map((s) => ({ step: s, date: s.id === 's0' ? inv.issueDate : addDays(inv.dueDate, s.offset) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  // the latest step whose date has passed is the one to send now
  const due = pending.filter((p) => p.date <= on);
  if (due.length) return { ...due[due.length - 1], due: true };
  return pending[0] ? { ...pending[0], due: false } : undefined;
}

/**
 * Builds the reminder text. The tone follows the step and the customer's
 * payment record; the text is generated automatically and is marked as such
 * (AI Act art. 50 transparency).
 */
export function reminderText(p: {
  inv: Invoice;
  customer: Customer;
  step: ReminderStep;
  company: string;
  link: string;
  score: string;
  eurFmt: (n: number) => string;
  dateFmt: (d: string) => string;
}): { subject: string; body: string; tone: string } {
  const { inv, customer, step, company, link, score } = p;
  const amount = p.eurFmt(openAmount(inv));
  const late = diffDays(inv.dueDate, today());
  let tone = step.tone;
  if (score === 'Δ' && tone === 'φιλικό') tone = 'ουδέτερο';
  if (score === 'A' && tone === 'αυστηρό') tone = 'ουδέτερο';

  const hello = `Καλησπέρα σας,`;
  const pay = `Μπορείτε να εξοφλήσετε σε λίγα δευτερόλεπτα, με την τράπεζά σας ή με QR, εδώ:\n${link}`;
  let lines: string[];
  if (late < 0) {
    lines = [hello, `σας υπενθυμίζουμε φιλικά ότι το τιμολόγιο ${inv.number} ποσού ${amount} λήγει στις ${p.dateFmt(inv.dueDate)}.`, pay];
  } else if (late === 0) {
    lines = [hello, `το τιμολόγιο ${inv.number} ποσού ${amount} λήγει σήμερα.`, pay];
  } else if (tone === 'αυστηρό') {
    lines = [
      hello,
      `το τιμολόγιο ${inv.number} ποσού ${amount} είναι ληξιπρόθεσμο εδώ και ${late} ημέρες.`,
      `Σύμφωνα με τον ν. 4152/2013, για καθυστέρηση μετά τη λήξη οφείλονται τόκοι υπερημερίας και αποζημίωση €40. Θα προτιμούσαμε να μη χρειαστεί να τα εφαρμόσουμε.`,
      pay,
    ];
  } else {
    lines = [hello, `το τιμολόγιο ${inv.number} ποσού ${amount} έληξε πριν από ${late} ημέρες. Αν έχει ήδη εξοφληθεί, αγνοήστε το μήνυμα.`, pay];
  }
  lines.push(`Με εκτίμηση,\n${company}`);
  lines.push(`— Το κείμενο δημιουργήθηκε αυτόματα από το InvoicePay.`);
  const subject = late > 0 ? `Ληξιπρόθεσμο τιμολόγιο ${inv.number} – ${company}` : `Υπενθύμιση πληρωμής ${inv.number} – ${company}`;
  return { subject, body: `${lines.join('\n\n')}`, tone };
}

// ---------- financing ----------

/** Indicative offer: 90% advance, 1,2% fee per 30 days until due (min. 1%). */
export function financingOffer(inv: Invoice, on = today()) {
  const days = Math.max(0, diffDays(on, inv.dueDate));
  const amount = openAmount(inv);
  const feeRate = Math.max(1, (1.2 * days) / 30) / 100;
  return { advance: Math.round(amount * 0.9 * 100) / 100, fee: Math.round(amount * feeRate * 100) / 100, days, feeRate };
}

// ---------- plans ----------

export const PLANS = {
  free: { name: 'Δωρεάν', price: 0, invoices: 10, banks: 1, ai: false },
  start: { name: 'Start', price: 19, invoices: 60, banks: 1, ai: false },
  pro: { name: 'Pro', price: 49, invoices: 300, banks: 3, ai: true },
  business: { name: 'Business', price: 129, invoices: 1500, banks: 99, ai: true },
} as const;

export const TX_FEE = 0.3;

export function monthlyUsage(state: State, on = today()) {
  const ym = on.slice(0, 7);
  const requests = state.invoices.filter((i) => i.issueDate.slice(0, 7) === ym).length;
  const bankPayments = state.bank.filter((t) => t.date.slice(0, 7) === ym && t.bank !== 'Χειροκίνητη').length;
  return { requests, bankPayments, fees: bankPayments * TX_FEE };
}

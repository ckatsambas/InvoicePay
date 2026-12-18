import { useSyncExternalStore } from 'react';
import { addDays, today } from './dates';
import { makeRF } from './finance';
import { applyMatch, reconcile } from './logic';
import type { BankTx, Customer, Invoice, ReminderStep, State } from './types';

const KEY = 'invoicepay:v1';

// ---------- seed (demo company, dates relative to today) ----------

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

/** Bank statements show names in capitals without accents. */
export const upper = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

export const BANKS = ['Εθνική Τράπεζα', 'Τράπεζα Πειραιώς', 'Alpha Bank', 'Eurobank'];

export function token(r = Math.random) {
  return Array.from({ length: 12 }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(r() * 32)]).join('');
}

export function newMark(r = Math.random) {
  return '4' + Array.from({ length: 14 }, () => Math.floor(r() * 10)).join('');
}

const DEFAULT_STEPS: ReminderStep[] = [
  { id: 's0', offset: 0, title: 'Αίτημα πληρωμής με την έκδοση', channel: 'email', enabled: true, tone: 'φιλικό' },
  { id: 's1', offset: -3, title: 'Φιλική υπενθύμιση πριν τη λήξη', channel: 'email', enabled: true, tone: 'φιλικό' },
  { id: 's2', offset: 0, title: 'Υπενθύμιση την ημέρα λήξης', channel: 'sms', enabled: true, tone: 'ουδέτερο' },
  { id: 's3', offset: 7, title: 'Ληξιπρόθεσμο: 1η υπενθύμιση', channel: 'email', enabled: true, tone: 'ουδέτερο' },
  { id: 's4', offset: 21, title: 'Ληξιπρόθεσμο: 2η υπενθύμιση', channel: 'email', enabled: true, tone: 'αυστηρό' },
];
// step s0 is sent at issue time, so its offset is relative to the issue date
export const ISSUE_STEP = 's0';

export function seed(): State {
  const r = rng(7);
  const t = today();
  const customers: Customer[] = [
    ['Δομική Αττικής ΑΕ', '094312879', 'logistirio@domiki-attikis.gr'],
    ['Μεταλλουργία Βοιωτίας ΑΕ', '998765435', 'accounts@metvoiotias.gr'],
    ['Κτίριο Plus ΙΚΕ', '801234560', 'info@ktirioplus.gr'],
    ['Ηλεκτρομηχανική Νότου ΟΕ', '082345674', 'pliromes@hlmnotou.gr'],
    ['Αρχιτεκτονικό Γραφείο Λάμπρου', '123456783', 'lambrou@arch-lambrou.gr'],
    ['Ξενοδοχεία Αιγαίου ΑΕ', '094444446', 'ap@aegeanhotels.gr'],
    ['Logistics Hub Ελλάδος ΑΕ', '800111224', 'finance@lhub.gr'],
    ['Θερμοϋδραυλική Πάτρας ΙΚΕ', '801999998', 'office@thermopatras.gr'],
  ].map(([name, afm, email], k) => ({ id: 'c' + (k + 1), name, afm, email }));
  // payment habit per customer (days after due), keeps the scores varied
  const habit = [-4, 2, 8, -1, 18, 3, 0, 26];

  const invoices: Invoice[] = [];
  const bank: BankTx[] = [];
  let no = 1001;
  for (let k = 0; k < 34; k++) {
    const ci = k % customers.length;
    const issue = addDays(t, -Math.floor(5 + r() * 115));
    const terms = [15, 30, 30, 45][Math.floor(r() * 4)];
    const amount = Math.round((400 + r() * 5600) / 10) * 10 + (r() < 0.5 ? 0.5 : 0);
    const id = 'i' + no;
    const inv: Invoice = {
      id,
      number: 'ΤΠΥ-' + no,
      mark: newMark(r),
      customerId: customers[ci].id,
      issueDate: issue,
      dueDate: addDays(issue, terms),
      amount,
      rf: makeRF('IP' + no),
      token: token(r),
      source: r() < 0.7 ? 'myDATA' : 'Πάροχος',
      payments: [],
      reminders: [{ stepId: ISSUE_STEP, date: issue, channel: 'email' }],
    };
    no++;
    invoices.push(inv);
    const payDate = addDays(inv.dueDate, habit[ci] + Math.floor(r() * 6) - 3);
    if (payDate < t) {
      const viaLink = r() < 0.75;
      bank.push({
        id: 't' + no,
        date: payDate,
        amount: inv.amount,
        payerName: upper(customers[ci].name),
        remittance: viaLink ? `${inv.rf} ΠΛΗΡΩΜΗ ΜΕΣΩ INVOICEPAY` : `ΕΞΟΦΛΗΣΗ ΤΙΜ ${inv.number}`,
        bank: BANKS[Math.floor(r() * 4)],
      });
    }
  }
  // two credits without a usable reference: one a person must confirm, one unknown
  const unpaid = invoices.filter((i) => !bank.some((b) => b.remittance.includes(i.rf) || b.remittance.includes(i.number)));
  const openOne = unpaid.find((i) => i.customerId === 'c5') ?? unpaid[0];
  bank.push({ id: 't9001', date: addDays(t, -1), amount: openOne.amount, payerName: upper(customers.find((c) => c.id === openOne.customerId)!.name.split(' ').slice(-1)[0]) + ' Κ.', remittance: 'ΜΕΤΑΦΟΡΑ', bank: 'Alpha Bank' });
  bank.push({ id: 't9002', date: addDays(t, -2), amount: 612.4, payerName: 'ΠΑΠΑΔΟΠΟΥΛΟΣ ΓΕΩΡΓΙΟΣ', remittance: 'ΚΑΤΑΘΕΣΗ', bank: 'Eurobank' });

  const state: State = {
    settings: {
      company: 'Τεχνική Κατασκευαστική ΙΚΕ',
      user: 'Μαρία',
      afm: '801555552',
      iban: 'GR1601101250000000012300695',
      ibanHolder: 'Τεχνική Κατασκευαστική ΙΚΕ',
      bic: 'ETHNGRAA',
      email: 'maria@techkat.gr',
      plan: 'pro',
      baselineDSO: 47,
      connections: { myDATA: true, Elorus: true, 'Εθνική Τράπεζα': true, 'Τράπεζα Πειραιώς': true, 'Alpha Bank': false, Eurobank: false },
    },
    customers,
    invoices,
    bank: bank.sort((a, b) => b.date.localeCompare(a.date)),
    steps: DEFAULT_STEPS,
    activity: [],
    seq: 9100,
  };
  // older history: reminders already sent for steps whose date has passed
  for (const inv of invoices) {
    for (const s of state.steps.filter((s) => s.id !== ISSUE_STEP)) {
      const d = addDays(inv.dueDate, s.offset);
      const paid = bank.find((b) => b.remittance.includes(inv.rf) || b.remittance.includes(inv.number));
      if (d < t && (!paid || d < paid.date)) inv.reminders.push({ stepId: s.id, date: d, channel: s.channel });
    }
  }
  reconcile(state);
  // one payment matched by hand, so the auto-match rate is not a perfect 100%
  const manual = state.bank.find((b) => b.rule === 'Αριθμός/MARK');
  if (manual) {
    manual.auto = false;
    manual.rule = 'Χειροκίνητα';
  }
  state.activity.unshift({ date: new Date().toISOString(), text: 'Φορτώθηκαν δεδομένα επίδειξης' });
  return state;
}

// ---------- store ----------

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch {
    /* storage unavailable: fall back to the demo data */
  }
  return seed();
}

let state: State = load();
const listeners = new Set<() => void>();

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore: the app keeps working in memory */
  }
}

export function getState() {
  return state;
}

export function update(fn: (draft: State) => void, log?: string) {
  const draft = structuredClone(state);
  fn(draft);
  if (log) draft.activity = [{ date: new Date().toISOString(), text: log }, ...draft.activity].slice(0, 50);
  state = draft;
  save();
  listeners.forEach((l) => l());
}

export function resetDemo() {
  state = seed();
  save();
  listeners.forEach((l) => l());
}

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => select(state),
  );
}

export function nextId(draft: State, prefix: string) {
  draft.seq += 1;
  return prefix + draft.seq;
}

export { applyMatch };

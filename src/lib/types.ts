export type ISODate = string; // YYYY-MM-DD

export interface Customer {
  id: string;
  name: string;
  afm: string;
  email: string;
  phone?: string;
}

export interface Payment {
  txId: string;
  date: ISODate;
  amount: number;
}

export interface ReminderLog {
  stepId: string;
  date: ISODate;
  channel: 'email' | 'sms';
}

export interface Invoice {
  id: string;
  number: string;
  mark: string; // myDATA registration number
  customerId: string;
  issueDate: ISODate;
  dueDate: ISODate;
  amount: number; // gross, EUR
  rf: string;
  token: string; // public payment-link token
  source: 'myDATA' | 'Πάροχος' | 'Χειροκίνητα' | 'CSV';
  payments: Payment[];
  reminders: ReminderLog[];
  financing?: { requestedOn: ISODate; advance: number; fee: number; status: 'Σε αξιολόγηση' | 'Εγκρίθηκε' };
}

export type MatchRule = 'RF' | 'Αριθμός/MARK' | 'Ποσό + ΑΦΜ/επωνυμία' | 'Ποσό' | 'Χειροκίνητα';

export interface BankTx {
  id: string;
  date: ISODate;
  amount: number;
  payerName: string;
  remittance: string;
  bank: string;
  invoiceId?: string;
  rule?: MatchRule;
  confidence?: number;
  auto?: boolean; // matched without a person
  suggestion?: { invoiceId: string; rule: MatchRule; confidence: number };
}

export interface ReminderStep {
  id: string;
  offset: number; // days from due date (negative = before)
  title: string;
  channel: 'email' | 'sms';
  enabled: boolean;
  tone: 'φιλικό' | 'ουδέτερο' | 'αυστηρό';
}

export type PlanId = 'free' | 'start' | 'pro' | 'business';

export interface Settings {
  company: string;
  user: string;
  afm: string;
  iban: string;
  ibanHolder: string;
  bic: string;
  email: string;
  plan: PlanId;
  baselineDSO: number;
  connections: Record<string, boolean>;
  accountantEmail?: string;
}

export interface State {
  settings: Settings;
  customers: Customer[];
  invoices: Invoice[];
  bank: BankTx[];
  steps: ReminderStep[];
  activity: { date: string; text: string }[];
  seq: number;
}

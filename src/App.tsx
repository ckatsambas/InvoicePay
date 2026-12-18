import { useMemo } from 'react';
import { Toast, useRoute } from './components/ui';
import { metrics } from './lib/logic';
import { useStore } from './lib/store';
import Bank from './pages/Bank';
import Customers from './pages/Customers';
import Dashboard from './pages/Dashboard';
import Financing from './pages/Financing';
import Invoices from './pages/Invoices';
import Pay from './pages/Pay';
import Reminders from './pages/Reminders';
import Settings from './pages/Settings';

const NAV: [string, string][] = [
  ['', 'Πίνακας ελέγχου'],
  ['invoices', 'Τιμολόγια'],
  ['reminders', 'Υπενθυμίσεις'],
  ['bank', 'Συμφωνία τράπεζας'],
  ['customers', 'Πελάτες & βαθμολογία'],
  ['financing', 'Χρηματοδότηση'],
  ['settings', 'Ρυθμίσεις & συνδέσεις'],
];

export default function App() {
  const route = useRoute();
  const state = useStore((s) => s);
  const m = useMemo(() => metrics(state), [state]);
  const unmatched = state.bank.filter((t) => !t.invoiceId).length;

  // the payer's page has no app chrome
  if (route[0] === 'pay') return (<><Pay token={route[1]} /><Toast /></>);

  const page = route[0] ?? '';
  const Page = { '': Dashboard, invoices: Invoices, reminders: Reminders, bank: Bank, customers: Customers, financing: Financing, settings: Settings }[page] ?? Dashboard;

  return (
    <div className="app">
      <aside className="side">
        <div className="logo"><img src="./favicon.svg" alt="" />InvoicePay</div>
        <nav className="nav">
          {NAV.map(([path, label]) => (
            <a key={path} href={'#/' + path} className={page === path ? 'on' : ''}>
              {label}
              {path === 'invoices' && m.overdueCount > 0 && <span className="count">{m.overdueCount}</span>}
              {path === 'bank' && unmatched > 0 && <span className="count">{unmatched}</span>}
            </a>
          ))}
        </nav>
        <div className="foot">
          Επίδειξη λειτουργίας: τα δεδομένα μένουν στον browser σας. Οι συνδέσεις με myDATA και τράπεζες είναι προσομοιωμένες.
        </div>
      </aside>
      <main className="main">
        <Page />
      </main>
      <Toast />
    </div>
  );
}

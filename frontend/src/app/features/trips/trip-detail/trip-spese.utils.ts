import { BudgetCategory, TripExpense } from '../../../core/models/trip.model';
import { ExpenseMember, Transfer, fromCents, isSettlement, toCents } from './components/trip-expenses-tab/trip-expenses.utils';

/** Saldo personale della sezione Spese (#233): «Ti devono € 42,50 da 2 persone» o «Devi € 18 a 1 persona». */
export interface MyBalance {
  kind: 'owed' | 'owe' | 'even';
  amount: number;
  /** Quante persone (debitori o creditori). */
  people: number;
}

/** Dalle restituzioni semplificate (le stesse di «Chi deve a chi»): quanto e da quante persone. */
export function myBalance(transfers: readonly Transfer[], me: string | undefined): MyBalance {
  if (!me) return { kind: 'even', amount: 0, people: 0 };
  const toMe = transfers.filter(t => t.to === me);
  const fromMe = transfers.filter(t => t.from === me);
  const sum = (list: Transfer[]) => fromCents(list.reduce((acc, t) => acc + toCents(t.amount), 0));
  if (toMe.length) return { kind: 'owed', amount: sum(toMe), people: new Set(toMe.map(t => t.from)).size };
  if (fromMe.length) return { kind: 'owe', amount: sum(fromMe), people: new Set(fromMe.map(t => t.to)).size };
  return { kind: 'even', amount: 0, people: 0 };
}

/** Una riga di «Chi deve a chi». */
export type DebtRow =
  | { kind: 'owed-me' | 'i-owe' | 'others'; from: string; to: string; amount: number }
  | { kind: 'even'; member: string };

/**
 * «Chi deve a chi»: prima chi deve a me, poi quanto devo io, poi i debiti tra gli altri (importi più alti prima);
 * in fondo chi è in pari (solo membri attuali).
 */
export function debtRows(transfers: readonly Transfer[], members: readonly ExpenseMember[], me: string | undefined): DebtRow[] {
  const rank = (t: Transfer) => t.to === me ? 0 : t.from === me ? 1 : 2;
  const rows: DebtRow[] = [...transfers]
    .sort((a, b) => rank(a) - rank(b) || toCents(b.amount) - toCents(a.amount) || a.from.localeCompare(b.from))
    .map(t => ({ kind: t.to === me ? 'owed-me' as const : t.from === me ? 'i-owe' as const : 'others' as const, from: t.from, to: t.to, amount: t.amount }));
  const involved = new Set(transfers.flatMap(t => [t.from, t.to]));
  for (const m of members) {
    if (!m.former && !involved.has(m.id)) rows.push({ kind: 'even', member: m.id });
  }
  return rows;
}

/**
 * Motivo del debito («Tram e pastéis»): le spese più recenti pagate da `to` in cui `from` ha una quota.
 * Le spese sono nell'ordine di inserimento; vuoto se non se ne trovano (es. debito nato da più passaggi).
 */
export function debtReason(expenses: readonly TripExpense[], from: string, to: string, max = 2): string[] {
  const titles: string[] = [];
  for (let i = expenses.length - 1; i >= 0 && titles.length < max; i--) {
    const e = expenses[i];
    if (isSettlement(e) || e.paidBy !== to || !(toCents(e.shares[from] ?? 0) > 0)) continue;
    const title = e.title.trim();
    if (title && !titles.includes(title)) titles.push(title);
  }
  return titles;
}

/** Tutte le spese (rimborsi esclusi) sono divise in parti uguali tra chi partecipa (al centesimo di resto). */
export function allSplitEqually(expenses: readonly TripExpense[]): boolean {
  const real = expenses.filter(e => !isSettlement(e));
  if (!real.length) return false;
  return real.every(e => {
    const cents = Object.values(e.shares).map(toCents);
    if (!cents.length) return false;
    return Math.max(...cents) - Math.min(...cents) <= 1;
  });
}

/** Spesa di una categoria e quota sul totale («€ 210 di cibo, il 34%»). */
export function categoryShare(expenses: readonly TripExpense[], category: BudgetCategory): { amount: number; percent: number } {
  let total = 0;
  let cat = 0;
  for (const e of expenses) {
    if (isSettlement(e)) continue;
    const c = toCents(e.amount);
    total += c;
    if (e.category === category) cat += c;
  }
  return { amount: fromCents(cat), percent: total > 0 ? Math.round((cat / total) * 100) : 0 };
}

/** «€ 153 a testa finora»: spese reali divise per i membri attuali (come il server, arrotondato al centesimo). */
export function perPerson(expenses: readonly TripExpense[], activeMembers: number): number {
  if (activeMembers <= 0) return 0;
  const total = expenses.filter(e => !isSettlement(e)).reduce((acc, e) => acc + toCents(e.amount), 0);
  return fromCents(Math.round(total / activeMembers));
}

/** «€ 612», «€ 42,50»: senza decimali per le cifre tonde. Valuta non valida → codice dopo la cifra. */
export function formatMoney(amount: number, currency: string, locale: string): string {
  const round = toCents(amount) % 100 === 0;
  const digits = round ? 0 : 2;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: currency || 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
  } catch {
    return `${amount.toFixed(digits)} ${currency}`;
  }
}

/** Spese dalla più recente: per data, e nello stesso giorno l'ultima aggiunta prima. */
export function expensesNewestFirst(expenses: readonly TripExpense[]): TripExpense[] {
  return expenses.map((e, i) => ({ e, i }))
    .sort((a, b) => b.e.date.localeCompare(a.e.date) || b.i - a.i)
    .map(x => x.e);
}

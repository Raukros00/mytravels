import { TripExpense } from '../../../core/models/trip.model';
import { ExpenseMember, computeBalances, simplifyDebts } from './components/trip-expenses-tab/trip-expenses.utils';
import { allSplitEqually, categoryShare, debtReason, debtRows, expensesNewestFirst, formatMoney, myBalance, perPerson } from './trip-spese.utils';

function exp(id: string, paidBy: string, amount: number, shares: Record<string, number>, extra: Partial<TripExpense> = {}): TripExpense {
  return { id, tripId: 't', title: id, amount, category: 'food', date: '2026-11-14', paidBy, splitAmong: Object.keys(shares), shares, ...extra };
}

const member = (id: string, former = false): ExpenseMember => ({ id, name: id, avatar: '', color: '', former });

describe('trip-spese.utils', () => {
  // me paga 90 per tre, marco paga 30 per me e luca.
  const expenses = [
    exp('Cena', 'me', 90, { me: 30, marco: 30, luca: 30 }),
    exp('Tram', 'me', 12, { me: 6, marco: 6 }, { category: 'transport' }),
    exp('Pastéis', 'marco', 30, { me: 15, luca: 15 })
  ];
  const transfers = simplifyDebts(computeBalances(expenses));

  it('saldo personale: ti devono, devi, in pari', () => {
    const mine = myBalance(transfers, 'me');
    expect(mine.kind).toBe('owed');
    // me: +102 −51 = 51
    expect(mine.amount).toBe(51);
    expect(mine.people).toBe(2);
    expect(myBalance(transfers, 'luca')).toEqual({ kind: 'owe', amount: 45, people: 1 });
    expect(myBalance([], 'me')).toEqual({ kind: 'even', amount: 0, people: 0 });
    expect(myBalance(transfers, undefined).kind).toBe('even');
  });

  it('chi deve a chi: prima a me, poi io, poi gli altri; in fondo chi è in pari (non gli ex membri)', () => {
    const t = [{ from: 'a', to: 'b', amount: 50 }, { from: 'me', to: 'b', amount: 5 }, { from: 'c', to: 'me', amount: 10 }, { from: 'd', to: 'me', amount: 20 }];
    const rows = debtRows(t, [member('me'), member('a'), member('b'), member('c'), member('d'), member('e'), member('x', true)], 'me');
    expect(rows.map(r => r.kind === 'even' ? `even:${r.member}` : `${r.kind}:${r.from}>${r.to}`)).toEqual([
      'owed-me:d>me', 'owed-me:c>me', 'i-owe:me>b', 'others:a>b', 'even:e'
    ]);
  });

  it('motivo del debito: le spese più recenti pagate dal creditore con una quota del debitore', () => {
    expect(debtReason(expenses, 'marco', 'me')).toEqual(['Tram', 'Cena']);
    expect(debtReason(expenses, 'luca', 'marco')).toEqual(['Pastéis']);
    expect(debtReason(expenses, 'luca', 'me', 1)).toEqual(['Cena']);
    expect(debtReason(expenses, 'me', 'luca')).toEqual([]);
    const withSettlement = [...expenses, exp('Pagamento', 'me', 5, { marco: 5 }, { type: 'settlement' })];
    expect(debtReason(withSettlement, 'marco', 'me')).toEqual(['Tram', 'Cena']);
  });

  it('divise in parti uguali (al centesimo di resto)', () => {
    expect(allSplitEqually(expenses)).toBeTrue();
    expect(allSplitEqually([exp('x', 'me', 10, { me: 3.34, a: 3.33, b: 3.33 })])).toBeTrue();
    expect(allSplitEqually([exp('x', 'me', 10, { me: 7, a: 3 })])).toBeFalse();
    expect(allSplitEqually([])).toBeFalse();
  });

  it('quota del cibo e spesa a testa (rimborsi esclusi)', () => {
    const all = [...expenses, exp('Pagamento', 'luca', 45, { me: 45 }, { type: 'settlement' })];
    expect(categoryShare(all, 'food')).toEqual({ amount: 120, percent: 91 });
    expect(categoryShare([], 'food')).toEqual({ amount: 0, percent: 0 });
    expect(perPerson(all, 3)).toBe(44);
    expect(perPerson(all, 0)).toBe(0);
    expect(perPerson([exp('x', 'me', 10, { me: 10 })], 3)).toBe(3.33);
  });

  it('importi: senza decimali per le cifre tonde', () => {
    const norm = (s: string) => s.replace(/\s/g, ' ');
    expect(norm(formatMoney(612, 'EUR', 'it-IT'))).toBe('612 €');
    expect(norm(formatMoney(42.5, 'EUR', 'it-IT'))).toBe('42,50 €');
    expect(norm(formatMoney(42.5, 'EUR', 'en-GB'))).toBe('€42.50');
    expect(formatMoney(3, 'XX', 'it-IT')).toBe('3 XX');
  });

  it('spese dalla più recente', () => {
    const list = [exp('a', 'me', 1, {}, { date: '2026-11-13' }), exp('b', 'me', 1, {}), exp('c', 'me', 1, {})];
    expect(expensesNewestFirst(list).map(e => e.id)).toEqual(['c', 'b', 'a']);
  });
});

import { TripExpense } from '../../../core/models/trip.model';
import { TripDayInfo } from '../../../core/utils/live-day.utils';
import { daysToReturn, doneProgress, formatAmount, joinMeta, todaySpending } from './today-summary.utils';

const expense = (amount: number, date: string, splitAmong: string[], extra: Partial<TripExpense> = {}): TripExpense => ({
  id: `${amount}-${date}`, tripId: 't1', title: 'Spesa', amount, category: 'food', date, paidBy: splitAmong[0],
  splitAmong, shares: {}, ...extra
});

const info = (state: TripDayInfo['state'], dayNumber: number, totalDays = 5): TripDayInfo => ({
  state, dayNumber, totalDays, daysToStart: 0, isLastDay: state === 'during' && dayNumber === totalDays
});

describe('today-summary.utils', () => {
  describe('todaySpending', () => {
    it('somma le spese di oggi (senza rimborsi) e divide per chi partecipa', () => {
      const result = todaySpending([
        expense(60, '2030-07-03', ['a', 'b', 'c', 'd']),
        expense(26, '2030-07-03', ['a', 'b']),
        expense(100, '2030-07-02', ['a', 'b', 'c', 'd']),
        expense(30, '2030-07-03', ['b'], { type: 'settlement' })
      ], '2030-07-03');
      expect(result).toEqual({ total: 86, perPerson: 21.5 });
    });

    it('senza spese oggi: zero', () => {
      expect(todaySpending([expense(10, '2030-07-01', ['a'])], '2030-07-03')).toEqual({ total: 0, perPerson: 0 });
    });

    it('conta i centesimi senza errori di arrotondamento', () => {
      expect(todaySpending([expense(0.1, 'd', ['a']), expense(0.2, 'd', ['a'])], 'd').total).toBe(0.3);
    });
  });

  it('formatAmount: decimali solo se servono', () => {
    expect(formatAmount(86, 'EUR', 'it-IT').replace(/\s/g, ' ')).toBe('86 €');
    expect(formatAmount(21.5, 'EUR', 'it-IT').replace(/\s/g, ' ')).toBe('21,50 €');
    expect(formatAmount(21.5, 'EUR', 'en-GB')).toBe('€21.50');
    expect(formatAmount(5, 'XYZ1', 'it-IT')).toBe('XYZ1 5');
  });

  it('daysToReturn: durante il viaggio i giorni che mancano, fuori null', () => {
    expect(daysToReturn(info('during', 3))).toBe(2);
    expect(daysToReturn(info('during', 5))).toBe(0);
    expect(daysToReturn(info('before', -1))).toBeNull();
    expect(daysToReturn(null)).toBeNull();
  });

  it('doneProgress: fatte, totale e percentuale', () => {
    expect(doneProgress([{ done: true }, { done: true }, { done: false }, { done: false }, { done: false }]))
      .toEqual({ done: 2, total: 5, percent: 40 });
    expect(doneProgress([])).toEqual({ done: 0, total: 0, percent: 0 });
  });

  it('joinMeta: unisce le parti non vuote', () => {
    expect(joinMeta(['13:30', null, ' Pranzo ', '', false, 'prenotato per 4'])).toBe('13:30 · Pranzo · prenotato per 4');
  });
});

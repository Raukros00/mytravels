import { TripExpense } from '../../../core/models/trip.model';
import { TripDayInfo } from '../../../core/utils/live-day.utils';

/**
 * Riepilogo del giorno nella sezione Oggi (#230): spesi oggi e quota a testa, giorni al ritorno, tappe fatte e
 * sottotitolo di una tappa. Solo funzioni pure.
 */

export interface TodaySpending {
  /** Speso oggi (rimborsi esclusi). */
  total: number;
  /** Totale diviso tra chi partecipa alle spese di oggi; 0 senza spese. */
  perPerson: number;
}

/**
 * Speso oggi (`yyyy-MM-dd`) e quota a testa: il totale diviso per le persone tra cui sono divise le spese di oggi
 * (con spese per pochi, la quota di chi c'era). I rimborsi tra membri non sono spese.
 */
export function todaySpending(expenses: readonly TripExpense[], today: string): TodaySpending {
  const list = expenses.filter(e => e.date === today && e.type !== 'settlement');
  const cents = list.reduce((sum, e) => sum + Math.round(e.amount * 100), 0);
  const people = new Set(list.flatMap(e => e.splitAmong ?? []));
  return {
    total: cents / 100,
    perPerson: people.size ? Math.round(cents / people.size) / 100 : 0
  };
}

/** Importo in formato breve: «€ 86», «€ 21,50» (decimali solo se servono). */
export function formatAmount(amount: number, currency: string, locale: string): string {
  const whole = Math.round(amount * 100) % 100 === 0;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency', currency: currency || 'EUR',
      minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2
    }).format(amount);
  } catch {
    return `${currency || 'EUR'} ${amount.toFixed(whole ? 0 : 2)}`;
  }
}

/** Giorni che mancano al ritorno durante il viaggio (0 l'ultimo giorno); null fuori dal viaggio. */
export function daysToReturn(info: TripDayInfo | null | undefined): number | null {
  return info?.state === 'during' ? info.totalDays - info.dayNumber : null;
}

/** «2 di 5 fatte»: quante tappe sono fatte e la percentuale per la barra. */
export function doneProgress(stops: readonly { done: boolean }[]): { done: number; total: number; percent: number } {
  const done = stops.filter(s => s.done).length;
  return { done, total: stops.length, percent: stops.length ? Math.round((done / stops.length) * 100) : 0 };
}

/** Il sottotitolo di una tappa: le parti non vuote unite da « · » («Pranzo · prenotato per 4 · Specialità…»). */
export function joinMeta(parts: readonly (string | null | undefined | false)[]): string {
  return parts.filter((p): p is string => !!p && !!p.trim()).map(p => p.trim()).join(' · ');
}

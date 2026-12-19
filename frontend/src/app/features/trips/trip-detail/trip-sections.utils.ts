import { TripDayInfo } from '../../../core/utils/live-day.utils';

/**
 * Sezioni del viaggio (#227, epica #226): Oggi · Itinerario · Food · Spese, più Gruppo e Piano
 * (Logistica e cose da vedere, #238). Ognuna ha la sua rotta figlia: `/trips/:id/<sezione>`.
 */
export type TripSection = 'oggi' | 'itinerario' | 'food' | 'spese' | 'gruppo' | 'piano';

export const TRIP_SECTIONS: readonly TripSection[] = ['oggi', 'itinerario', 'food', 'spese', 'gruppo', 'piano'];

/** Sezioni nella barra in basso del telefono (il «+» sta in mezzo); Gruppo e Piano sono nel menu della testata. */
export const MOBILE_BAR_SECTIONS: readonly TripSection[] = ['oggi', 'itinerario', 'food', 'spese'];

/** Icone Material Symbols delle sezioni. */
export const SECTION_ICONS: Readonly<Record<TripSection, string>> = {
  oggi: 'wb_sunny',
  itinerario: 'route',
  food: 'restaurant',
  spese: 'account_balance_wallet',
  gruppo: 'group',
  piano: 'checklist'
};

/** La sezione di un segmento dell'URL (`oggi`, `food`…); null se non è una sezione. */
export function parseTripSection(value: string | null | undefined): TripSection | null {
  return TRIP_SECTIONS.find(s => s === value) ?? null;
}

/**
 * Le schede del vecchio dettaglio (`?tab=`, es. dai «primi passi» dopo la creazione #198) nella sezione nuova:
 * Logistica (`flights`, `hotel`) e Attività finiscono in Piano. Null se il valore non è una scheda conosciuta.
 */
export function sectionForTab(tab: string | null | undefined): TripSection | null {
  switch (tab) {
    case 'itinerary': return 'itinerario';
    case 'food': return 'food';
    case 'expenses': return 'spese';
    case 'activities':
    case 'flights':
    case 'hotel': return 'piano';
    default: return null;
  }
}

/**
 * Sezione aperta da `/trips/:id` senza sezione: quella del vecchio `?tab=` se c'è, altrimenti Oggi durante il
 * viaggio e Itinerario prima della partenza e dopo il ritorno (come il pianificatore di prima).
 */
export function defaultTripSection(tab: string | null | undefined, state: TripDayInfo['state']): TripSection {
  return sectionForTab(tab) ?? (state === 'during' ? 'oggi' : 'itinerario');
}

/** Riga sotto il nome del viaggio nella testata: chiave di traduzione e parametri. */
export interface TripHeaderMeta {
  key: string;
  params: Record<string, string | number>;
}

/**
 * «Giorno 3 di 5 · sabato 14 novembre» durante il viaggio (oggi secondo l'orologio dell'app); prima della
 * partenza i giorni che mancano e le date, dopo il ritorno solo le date.
 */
export function tripHeaderMeta(info: TripDayInfo, todayLabel: string, rangeLabel: string): TripHeaderMeta {
  switch (info.state) {
    case 'during':
      return { key: 'trip.header.during', params: { day: info.dayNumber, total: info.totalDays, date: todayLabel } };
    case 'before':
      return info.daysToStart === 1
        ? { key: 'trip.header.tomorrow', params: { range: rangeLabel } }
        : { key: 'trip.header.before', params: { days: info.daysToStart, range: rangeLabel } };
    default:
      return { key: 'trip.header.after', params: { range: rangeLabel } };
  }
}

function localDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** «sabato 14 novembre» da una data `yyyy-MM-dd` (ora locale, mai `toISOString`). */
export function formatLongDate(iso: string, locale: string): string {
  const date = localDate(iso);
  return date ? date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }) : '';
}

/** «12 – 16 nov» nello stesso mese, «30 nov – 2 dic» a cavallo di due mesi, «12 nov» per un giorno solo. */
export function formatDateRange(startIso: string, endIso: string, locale: string): string {
  const start = localDate(startIso);
  const end = localDate(endIso);
  if (!start || !end) return '';
  const dayMonth = (d: Date) => d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }).replace('.', '');
  if (start.getTime() === end.getTime()) return dayMonth(start);
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  return sameMonth ? `${start.getDate()} – ${dayMonth(end)}` : `${dayMonth(start)} – ${dayMonth(end)}`;
}

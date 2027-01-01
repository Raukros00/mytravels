import { AirportTransfer, TripActivity } from '../../../core/models/trip.model';

/**
 * Sezione «Piano» del viaggio (#238): logistica (voli, alloggio, spostamenti) e cose da vedere.
 * Funzioni pure, provate in trip-plan.utils.spec.ts.
 */

/** Cerca per nome, indirizzo e note (senza maiuscole e accenti). */
export function matchesActivityQuery(activity: TripActivity, query: string): boolean {
  const q = normalize(query);
  if (!q) return true;
  return [activity.name, activity.address, activity.notes].some(text => normalize(text ?? '').includes(q));
}

/** Le cose da vedere divise: prima quelle da pianificare (in ordine di nome), poi quelle già in un giorno. */
export interface ActivityGroups {
  toPlan: TripActivity[];
  planned: TripActivity[];
}

/**
 * Da pianificare: senza giorno, in ordine alfabetico. Già nei giorni: per giorno, poi orario d'inizio
 * (le senza orario in fondo al giorno), poi nome.
 */
export function groupActivities(activities: readonly TripActivity[] | undefined, query = ''): ActivityGroups {
  const list = (activities ?? []).filter(a => matchesActivityQuery(a, query));
  const byName = (a: TripActivity, b: TripActivity) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' });
  const toPlan = list.filter(a => !a.assignedDay).sort(byName);
  const planned = list.filter(a => !!a.assignedDay).sort((a, b) =>
    (a.assignedDay! - b.assignedDay!)
    || (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99')
    || byName(a, b));
  return { toPlan, planned };
}

/** Icona Material Symbols del mezzo consigliato dall'aeroporto. */
export function transferIcon(option?: AirportTransfer['recommendedOption'] | null): string {
  switch (option) {
    case 'metro': return 'subway';
    case 'train': return 'train';
    case 'taxi': return 'local_taxi';
    case 'uber': return 'directions_car';
    case 'bus': return 'directions_bus';
    default: return 'commute';
  }
}

/** Chiave di traduzione del mezzo consigliato (`trip.plan.transfers.options.*`); «Da definire» se manca. */
export function transferOptionKey(option?: AirportTransfer['recommendedOption'] | null): string {
  const known = ['metro', 'train', 'bus', 'taxi', 'uber', 'other'];
  return `trip.plan.transfers.options.${option && known.includes(option) ? option : 'none'}`;
}

/** Sigla dell'aeroporto («BCN» da «BCN – El Prat»); vuota se non c'è. */
export function airportCode(airport?: string | null): string {
  const text = (airport ?? '').trim();
  if (!text) return '';
  const match = /^[A-Z]{3}\b/.exec(text);
  return match ? match[0] : text.slice(0, 3).toUpperCase();
}

/**
 * «10:30 · 15 set» da una data e ora `yyyy-MM-ddTHH:mm` (ora locale del volo, così come è scritta):
 * niente conversioni di fuso. Vuota se non è leggibile.
 */
export function formatFlightTime(value: string | null | undefined, locale: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value ?? '');
  if (!m) return '';
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const day = date.toLocaleDateString(locale, { day: 'numeric', month: 'short' }).replace('.', '');
  return `${m[4]}:${m[5]} · ${day}`;
}

/** «12 set» da una data `yyyy-MM-dd` (ora locale); vuota se non è leggibile. */
export function formatShortDate(value: string | null | undefined, locale: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  if (!m) return '';
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'short' }).replace('.', '');
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

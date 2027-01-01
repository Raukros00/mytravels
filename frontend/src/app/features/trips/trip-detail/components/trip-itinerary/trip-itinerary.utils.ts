import { FlightDetails } from '../../../../../core/models/trip.model';
import { TripPoll } from '../../../../../core/models/trip-poll.model';
import { addDaysIso } from '../../../../../core/utils/date.utils';
import { toMinutes } from '../../../../../core/utils/day-schedule.utils';
import { MapPlace, ROUTE_FACTOR, walkEstimate } from '../../../../../core/utils/directions.utils';
import { insertionIndex, pollMinutes } from '../../../trip-polls/trip-poll.utils';

/**
 * Itinerario in stile Mercato (#231): giorni del viaggio con numero di tappe e note, riepilogo della giornata
 * («5 tappe · 2 fatte · 6,4 km a piedi»), spostamenti tra le tappe e tappe «da decidere» dei voti. Funzioni pure.
 */

/** Oltre questa distanza in linea d'aria uno spostamento non si conta a piedi (si va con i mezzi). */
export const MAX_WALK_METERS = 3000;

export interface DayChip {
  day: number;
  /** `yyyy-MM-dd`. */
  date: string;
  /** Giorno della settimana abbreviato («sab»). */
  weekday: string;
  /** Giorno del mese («14»). */
  dayOfMonth: number;
  stops: number;
  isToday: boolean;
  isPast: boolean;
  /** Ora del volo di quel giorno (`HH:mm`, partenza del ritorno o arrivo dell'andata), se c'è. */
  flightTime: string | null;
}

/** Ora `HH:mm` di una data-ora locale `yyyy-MM-ddTHH:mm…` se cade nel giorno `date`. */
function timeOn(dateTime: string | null | undefined, date: string): string | null {
  if (!dateTime || !dateTime.startsWith(date)) return null;
  const time = dateTime.slice(11, 16);
  return /^\d{2}:\d{2}$/.test(time) ? time : null;
}

/** Il volo di un giorno: partenza del ritorno, altrimenti arrivo dell'andata. */
export function flightTimeOn(flights: FlightDetails | null | undefined, date: string): string | null {
  return timeOn(flights?.returnFlight?.departureDateTime, date) ?? timeOn(flights?.outboundFlight?.arrivalDateTime, date);
}

/** I giorni del viaggio per la barra dei giorni. `today` è la data dell'orologio dell'app. */
export function dayChips(
  startDate: string, days: readonly number[], stopsPerDay: (day: number) => number, today: string,
  flights: FlightDetails | null | undefined, locale: string
): DayChip[] {
  return days.map(day => {
    const date = addDaysIso(startDate, day - 1);
    const [y, m, d] = date.split('-').map(Number);
    const weekday = new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: 'short' }).replace('.', '');
    return {
      day, date, weekday, dayOfMonth: d, stops: stopsPerDay(day),
      isToday: date === today, isPast: date < today, flightTime: flightTimeOn(flights, date)
    };
  });
}

/** «Sabato 14» / «Saturday 14». */
export function dayTitle(date: string, locale: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const weekday = new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: 'long' });
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${d}`;
}

export interface Leg {
  meters: number;
  minutes: number;
  /** A piedi (entro `MAX_WALK_METERS`) o con i mezzi. */
  walk: boolean;
}

interface LegStop {
  name: string;
  address?: string | null;
  coordinates?: { lat: number; lng: number } | null;
  skipped?: boolean;
}

/**
 * Spostamento verso ogni tappa dalla precedente non saltata (la prima: dalla partenza della giornata, se c'è),
 * solo se entrambe hanno coordinate.
 */
export function dayLegs(stops: readonly LegStop[], start: MapPlace | null = null): (Leg | null)[] {
  let previous: MapPlace | null = start;
  return stops.map(stop => {
    const here: MapPlace = { name: stop.name, address: stop.address ?? null, coordinates: stop.coordinates ?? null };
    const estimate = walkEstimate(previous, here);
    if (!stop.skipped && here.coordinates) previous = here;
    return estimate ? { meters: estimate.meters, minutes: estimate.minutes, walk: estimate.meters <= MAX_WALK_METERS } : null;
  });
}

/** Chilometri a piedi della giornata: gli spostamenti a piedi, sul percorso stimato (linea d'aria × fattore). */
export function walkingMeters(legs: readonly (Leg | null)[]): number {
  return legs.reduce((sum, leg) => sum + (leg?.walk ? leg.meters * ROUTE_FACTOR : 0), 0);
}

/** «6,4 km» (it) / «6.4 km» (en), un decimale. */
export function formatKm(meters: number, locale: string): string {
  return `${(meters / 1000).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
}

export interface ItineraryRow<T> {
  key: string;
  /** Tappa e sua posizione tra le tappe (per frecce e trascinamento). */
  item?: T;
  index?: number;
  poll?: TripPoll;
}

/** Le tappe con i voti «da decidere» inseriti al loro orario (senza orario in fondo). */
export function itineraryRows<T extends { id: string; startMinutes: number | null }>(items: readonly T[], polls: readonly TripPoll[]): ItineraryRow<T>[] {
  const rows: ItineraryRow<T>[] = items.map((item, index) => ({ key: item.id, item, index }));
  const minutes = items.map(i => i.startMinutes);
  for (const poll of [...polls].reverse()) {
    rows.splice(insertionIndex(minutes, poll), 0, { key: `poll:${poll.id}`, poll });
  }
  return rows;
}

/** Minuti di inizio dall'etichetta dell'orario («10:00–12:30» → 600); null se non è un orario. */
export function startMinutes(timeLabel: string | null | undefined): number | null {
  const match = /^(\d{2}):(\d{2})/.exec(timeLabel ?? '');
  return match ? toMinutes(`${match[1]}:${match[2]}`) : null;
}

/** Orario nel cerchio della tappa: l'inizio («10:00–12:30» → «10:00»), null se non è un orario. */
export function circleTime(timeLabel: string | null | undefined): string | null {
  return /^(\d{2}:\d{2})/.exec(timeLabel ?? '')?.[1] ?? null;
}

export interface StopMetaInput {
  timeLabel?: string | null;
  /** Il cerchio mostra già l'orario (tappa da fare con un orario). */
  timeInCircle: boolean;
  /** Pasto o categoria («Pranzo», «Museo»). */
  kind: string;
  /** «prenotato per 4» (#236). */
  booked?: string | null;
  /** «Fatta» / «Saltata». */
  status?: string | null;
}

/**
 * Riga di dettaglio della tappa, come nel design: «Pranzo · prenotato per 4», «11:00 · Monumento · Fatta»
 * (fatta: il cerchio mostra il segno, l'orario passa qui), «pomeriggio · Visita» (testo libero).
 */
export function stopMeta(input: StopMetaInput): string {
  const label = input.timeLabel?.trim() || null;
  const time = input.timeInCircle ? null : circleTime(label) ?? label;
  return [time, input.kind, input.booked, input.status]
    .filter((p): p is string => !!p && !!p.trim())
    .map(p => p.trim())
    .join(' · ');
}

/** Voti «da decidere» di un giorno: pasti e sondaggi aperti o in pareggio (i decisi sono già tappe). */
export function pendingDayPolls(polls: readonly TripPoll[], day: number): TripPoll[] {
  return polls
    .filter(p => p.day === day && p.status !== 'decided')
    .sort((a, b) => (pollMinutes(a) ?? 24 * 60) - (pollMinutes(b) ?? 24 * 60));
}

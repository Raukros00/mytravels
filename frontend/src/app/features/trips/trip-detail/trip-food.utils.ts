import { FoodCategory, GeoPoint, TripActivity, TripPlaceToEat } from '../../../core/models/trip.model';
import { addDaysIso } from '../../../core/utils/date.utils';
import { haversineMeters, hasCoords } from '../../../core/utils/geo.utils';
import { PlaceStatus } from './models/place-status.model';
import { TripPoll } from './models/trip-poll.model';

/** Filtri della sezione Food (#232): Tutto · Da votare · Prenotati · Provati. */
export type FoodFilter = 'all' | 'vote' | 'booked' | 'tried';

export const FOOD_FILTERS: readonly FoodFilter[] = ['all', 'vote', 'booked', 'tried'];

/** Stato di un posto per la lista: prenotato, provato, chi l'ha aggiunto. */
export interface FoodPlaceState {
  booked: boolean;
  bookedFor: number | null;
  tried: boolean;
  /** Provato segnato a mano: si può togliere (quello della tappa fatta no). */
  triedManually: boolean;
  addedBy: string | null;
}

/**
 * Stato di un posto: la risposta più recente degli endpoint di #236 se c'è, altrimenti i campi del viaggio
 * (che il server riporta su ogni posto). Un posto visitato nell'itinerario è provato anche senza i campi nuovi.
 */
export function foodPlaceState(place: TripPlaceToEat, status?: PlaceStatus | null): FoodPlaceState {
  if (status) {
    return {
      booked: status.booked,
      bookedFor: status.bookedFor,
      tried: status.tried,
      triedManually: status.triedManually,
      addedBy: status.addedBy ?? place.addedBy ?? null
    };
  }
  const bookedFor = place.bookedFor ?? null;
  return {
    booked: bookedFor != null,
    bookedFor,
    tried: !!place.tried || !!place.isVisited,
    triedManually: !!place.triedManually,
    addedBy: place.addedBy ?? null
  };
}

/** Voti del pasto ancora aperti: i più vicini alla chiusura prima. */
export function openMealPolls(polls: readonly TripPoll[]): TripPoll[] {
  return polls
    .filter(p => p.kind === 'meal' && p.status === 'open')
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.id.localeCompare(b.id));
}

/** Voti del pasto chiusi in pareggio (o senza opzioni) che l'utente deve decidere. */
export function tiedMealPollsToDecide(polls: readonly TripPoll[]): TripPoll[] {
  return polls.filter(p => p.kind === 'meal' && p.status === 'closed' && p.canManage)
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
}

/** Posti proposti nei voti del pasto aperti («Da votare»). */
export function placesToVote(polls: readonly TripPoll[]): Set<string> {
  const ids = new Set<string>();
  for (const p of openMealPolls(polls)) {
    for (const o of p.options) if (o.placeId) ids.add(o.placeId);
  }
  return ids;
}

export interface FoodCounts {
  all: number;
  vote: number;
  booked: number;
  tried: number;
}

/** Conteggi dei filtri, sugli stessi stati usati dalla lista. */
export function foodCounts(places: readonly TripPlaceToEat[], stateOf: (p: TripPlaceToEat) => FoodPlaceState, toVote: ReadonlySet<string>): FoodCounts {
  let booked = 0;
  let tried = 0;
  let vote = 0;
  for (const p of places) {
    const s = stateOf(p);
    if (s.booked) booked++;
    if (s.tried) tried++;
    if (toVote.has(p.id)) vote++;
  }
  return { all: places.length, vote, booked, tried };
}

/** Il posto contiene il testo cercato (nome, specialità, indirizzo, note), senza badare a maiuscole e accenti. */
export function matchesFoodQuery(place: TripPlaceToEat, query: string): boolean {
  const q = normalize(query.trim());
  if (!q) return true;
  return [place.name, place.specialties, place.address, place.notes].some(v => !!v && normalize(v).includes(q));
}

export function filterFoodPlaces(
  places: readonly TripPlaceToEat[],
  filter: FoodFilter,
  query: string,
  stateOf: (p: TripPlaceToEat) => FoodPlaceState,
  toVote: ReadonlySet<string>
): TripPlaceToEat[] {
  return places.filter(p => {
    if (!matchesFoodQuery(p, query)) return false;
    switch (filter) {
      case 'vote': return toVote.has(p.id);
      case 'booked': return stateOf(p).booked;
      case 'tried': return stateOf(p).tried;
      default: return true;
    }
  });
}

/** Ordine dei pasti nella giornata, per l'elenco senza posizione. */
const MEAL_ORDER: Record<FoodCategory, number> = { breakfast: 0, lunch: 1, snack: 2, aperitivo: 3, dinner: 4 };

export interface SortedFoodPlace {
  place: TripPlaceToEat;
  /** Metri da te; null senza posizione del telefono o senza coordinate del posto. */
  meters: number | null;
}

/**
 * «In lista»: per distanza da te con la posizione del telefono (#108; i posti senza coordinate in fondo, per nome),
 * altrimenti per pasto (colazione → cena) e nome.
 */
export function sortFoodPlaces(places: readonly TripPlaceToEat[], position: GeoPoint | null): SortedFoodPlace[] {
  const rows = places.map(place => ({
    place,
    meters: position && hasCoords(place.coordinates) ? haversineMeters(position, place.coordinates) : null
  }));
  const byName = (a: SortedFoodPlace, b: SortedFoodPlace) => a.place.name.localeCompare(b.place.name, 'it', { sensitivity: 'base' });
  if (position) {
    return rows.sort((a, b) => {
      if (a.meters != null && b.meters != null && a.meters !== b.meters) return a.meters - b.meters;
      if (a.meters != null && b.meters == null) return -1;
      if (a.meters == null && b.meters != null) return 1;
      return byName(a, b);
    });
  }
  return rows.sort((a, b) =>
    (MEAL_ORDER[a.place.category] ?? 9) - (MEAL_ORDER[b.place.category] ?? 9) || byName(a, b));
}

/** Quando cade il voto del pasto rispetto a oggi: «Cena di stasera», «Pranzo di domani», «Cena · giorno 4». */
export type PollWhen = 'today' | 'tomorrow' | 'day';

export function pollWhen(date: string | null, today: string): PollWhen {
  if (date === today) return 'today';
  if (date && date === addDaysIso(today, 1)) return 'tomorrow';
  return 'day';
}

/** Chiave di traduzione del titolo del voto del pasto (`trip.food.poll.title.<meal>_<when>`). */
export function mealPollTitleKey(poll: Pick<TripPoll, 'meal' | 'date'>, today: string): string {
  const meal = poll.meal && poll.meal in MEAL_ORDER ? poll.meal : 'dinner';
  return `trip.food.poll.title.${meal}_${pollWhen(poll.date, today)}`;
}

/** Ora locale `HH:mm` di un istante ISO; vuota se non si legge. */
export function clockTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** La scadenza cade oggi (ora locale)? Se no si mostra anche il giorno. */
export function isSameLocalDay(iso: string, now: Date): boolean {
  const d = new Date(iso);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}

/** Iniziali per il cerchio della proposta («Marco Rossi» → «MR»). */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** Attività salvate entro `radius` metri dal posto, le più vicine prima. */
export function nearbyActivities(place: TripPlaceToEat, activities: readonly TripActivity[], radius = 1500): { activity: TripActivity; meters: number }[] {
  const origin = place.coordinates;
  if (!hasCoords(origin)) return [];
  return activities
    .filter(a => hasCoords(a.coordinates))
    .map(activity => ({ activity, meters: haversineMeters(origin, activity.coordinates as GeoPoint) }))
    .filter(n => n.meters <= radius)
    .sort((a, b) => a.meters - b.meters);
}

/**
 * Scadenza ISO-8601 con fuso a partire da data (`yyyy-MM-dd`) e ora (`HH:mm`) locali del telefono; null se mancano
 * o non si leggono. Il server la vuole con il fuso (es. `2026-11-14T18:00:00+01:00`).
 */
export function localDeadlineIso(date: string, time: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  const t = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time ?? '');
  if (!m || !t) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +t[1], +t[2], 0, 0);
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${m[1]}-${m[2]}-${m[3]}T${t[1]}:${t[2]}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function normalize(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

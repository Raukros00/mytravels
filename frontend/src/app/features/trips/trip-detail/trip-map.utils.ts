import { GeoPoint } from '../../../core/models/trip.model';
import { haversineMeters } from '../../../core/utils/geo.utils';
import { LiveStopStatus } from '../../../core/utils/live-day.utils';
import { MapStopPoint, MapStopState } from '../../../shared/components/map/map.model';

/**
 * Mappa delle tappe della giornata (#228): dalle tappe (nell'ordine della giornata, con il loro stato) ai punti
 * della mappa Mercato, con la partenza della giornata (#181), l'alloggio e la posizione del telefono (#108).
 */

/** Una tappa della giornata, nello stesso ordine dell'elenco. */
export interface DayMapStop {
  id: string;
  type: 'activity' | 'food';
  name: string;
  address?: string;
  coordinates?: GeoPoint | null;
  timeLabel?: string;
  details?: string;
  state: MapStopState;
}

export interface DayMapPlace {
  name: string;
  address?: string | null;
  coordinates?: GeoPoint | null;
}

/** Testi già tradotti per i popup. */
export interface DayMapLabels {
  start: string;
  hotel: string;
  me: string;
  states: Record<MapStopState, string>;
}

export interface DayMapInput {
  stops: readonly DayMapStop[];
  start?: DayMapPlace | null;
  hotel?: DayMapPlace | null;
  me?: GeoPoint | null;
  labels: DayMapLabels;
}

/** L'alloggio non si ripete se è lui stesso il punto di partenza (stesso posto a meno di 150 m). */
const SAME_PLACE_METERS = 150;

function located(p: { coordinates?: GeoPoint | null } | null | undefined): p is { coordinates: GeoPoint } {
  return p?.coordinates?.lat != null && p.coordinates.lng != null;
}

/**
 * Punti della mappa: la partenza (inizio del percorso), l'alloggio (inizio del percorso solo se non c'è una
 * partenza, come nella guida), le tappe con una posizione vera numerate come nell'elenco (le altre restano
 * fuori senza cambiare i numeri) e la posizione del telefono, fuori dal percorso.
 */
export function dayMapPoints(input: DayMapInput): MapStopPoint[] {
  const { start, hotel, me, labels } = input;
  const points: MapStopPoint[] = [];
  const hasStart = located(start);
  if (hasStart) {
    points.push({
      id: 'day_start', name: start.name || start.address || labels.start, category: 'start',
      lat: start.coordinates.lat, lng: start.coordinates.lng, address: start.address ?? undefined, timeSlot: labels.start
    });
  }
  if (located(hotel)) {
    const sameAsStart = hasStart && haversineMeters(hotel.coordinates, start.coordinates) < SAME_PLACE_METERS;
    if (!sameAsStart) {
      points.push({
        id: 'hotel_stop', name: hotel.name || hotel.address || labels.hotel, category: 'hotel',
        lat: hotel.coordinates.lat, lng: hotel.coordinates.lng, address: hotel.address ?? undefined,
        timeSlot: labels.hotel, inRoute: !hasStart
      });
    }
  }
  input.stops.forEach((stop, index) => {
    if (!located(stop)) return;
    points.push({
      id: stop.id, name: stop.name, category: stop.type, lat: stop.coordinates.lat, lng: stop.coordinates.lng,
      address: stop.address, timeSlot: stop.timeLabel, details: stop.details,
      order: index + 1, state: stop.state, stateLabel: labels.states[stop.state]
    });
  });
  if (me?.lat != null && me.lng != null) {
    points.push({ id: 'me', name: labels.me, category: 'me', lat: me.lat, lng: me.lng, inRoute: false });
  }
  return points;
}

/** Testi dei popup dalle traduzioni (`trip.map.*`); `translate` restituisce il testo di una chiave. */
export function dayMapLabels(translate: (key: string) => string): DayMapLabels {
  const t = (key: string) => translate(`trip.map.${key}`);
  return {
    start: t('start'),
    hotel: t('hotel'),
    me: t('me'),
    states: {
      done: t('states.done'), next: t('states.next'), todo: t('states.todo'), pending: t('states.pending'), skipped: t('states.skipped')
    }
  };
}

/** Per l'etichetta riassuntiva: tappe sulla mappa e quante sono fatte. */
export function dayMapSummary(points: readonly MapStopPoint[]): { places: number; done: number } {
  const stops = points.filter(p => p.order != null);
  return { places: stops.length, done: stops.filter(p => p.state === 'done').length };
}

/** Stato del segnaposto dallo stato della riga nella guida di oggi: in corso e prossima sono la stessa cosa. */
export function pinStateFromLive(status: LiveStopStatus): MapStopState {
  switch (status) {
    case 'done': return 'done';
    case 'skipped': return 'skipped';
    case 'current':
    case 'next': return 'next';
    default: return 'todo';
  }
}

/** Stato del segnaposto nell'itinerario: fatta, saltata o da fare. */
export function pinStateFromItem(item: { isCompleted?: boolean; isSkipped?: boolean }): MapStopState {
  if (item.isCompleted) return 'done';
  if (item.isSkipped) return 'skipped';
  return 'todo';
}

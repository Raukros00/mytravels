/**
 * Suggerimenti di cosa visitare (#183): da luogo suggerito ad attività del viaggio. Solo funzioni pure.
 */
import { ActivityCategory, TripActivity } from '../models/trip.model';
import { PlaceSuggestion } from '../models/suggestion.model';

const CATEGORIES: readonly ActivityCategory[] = ['monument', 'museum', 'nature', 'experience', 'shopping', 'other'];

/** Quanti luoghi sono già spuntati all'apertura: i primi, i più consigliati. */
export const PRESELECTED = 5;

/**
 * Attività nel backlog (senza giorno) con posizione e indirizzo; nelle note la descrizione e la fonte
 * (Wikipedia è CC BY-SA: serve l'attribuzione con il link alla voce).
 */
export function suggestionToActivity(s: PlaceSuggestion): Omit<TripActivity, 'id' | 'tripId'> {
  const description = s.description.trim();
  const source = s.sourceUrl ? `Fonte: Wikipedia (CC BY-SA) – ${s.sourceUrl}` : '';
  return {
    name: s.name.trim(),
    category: CATEGORIES.includes(s.category) ? s.category : 'other',
    address: s.address?.trim() ?? '',
    coordinates: Number.isFinite(s.lat) && Number.isFinite(s.lng) ? { lat: s.lat, lng: s.lng } : undefined,
    ticketsRequired: false,
    ticketPrice: 0,
    currency: 'EUR',
    bookingRequired: false,
    bookingUrl: '',
    openingHours: '',
    closingDays: '',
    notes: [description, source].filter(Boolean).join('\n\n'),
    assignedDay: null
  };
}

/** Id spuntati all'apertura: i primi {@link PRESELECTED} della lista (già in ordine di consiglio). */
export function defaultSelection(places: readonly PlaceSuggestion[]): Set<string> {
  return new Set(places.slice(0, PRESELECTED).map(p => p.id));
}

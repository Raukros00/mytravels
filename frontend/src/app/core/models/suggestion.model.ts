import { ActivityCategory } from './trip.model';

/** Luogo da visitare suggerito (#183): reale, da Wikipedia, con coordinate. */
export interface PlaceSuggestion {
  /** Id Wikidata (es. "Q962184"). */
  id: string;
  name: string;
  category: ActivityCategory;
  /** Inizio della voce di Wikipedia (CC BY-SA). */
  description: string;
  /** Voce di Wikipedia, per l'attribuzione. */
  sourceUrl: string;
  lat: number;
  lng: number;
  /** Indirizzo dal reverse geocoding; può essere vuoto. */
  address: string;
}

export interface PlaceSuggestions {
  /** false se il backend non ha Wikipedia configurata. */
  enabled: boolean;
  /** "ai": scelti e ordinati da Claude; "popularity": per importanza. */
  ranking: 'ai' | 'popularity';
  places: PlaceSuggestion[];
}

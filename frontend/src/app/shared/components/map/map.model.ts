/** Tipi della mappa (senza Leaflet: li usano anche le funzioni pure e i loro test). */

/** Stato di una tappa sulla mappa Mercato (#228), lo stesso delle righe: fatta, prossima/in corso, da fare, da decidere. */
export type MapStopState = 'done' | 'next' | 'todo' | 'pending' | 'skipped';

export interface MapStopPoint {
  id: string;
  name: string;
  /** `me`: la posizione del telefono (#108). */
  category: 'hotel' | 'activity' | 'food' | 'transport' | 'start' | 'me';
  lat: number;
  lng: number;
  address?: string;
  timeSlot?: string;
  details?: string;
  /** Mercato: numero della tappa nella giornata (lo stesso ordine dell'elenco). */
  order?: number;
  /** Mercato: stato della tappa (colore e forma del segnaposto). */
  state?: MapStopState;
  /** Mercato: lo stato già tradotto, per il popup e il titolo del segnaposto. */
  stateLabel?: string;
  /** Mercato: fa parte del percorso della giornata (default sì; no per alloggio e posizione). */
  inRoute?: boolean;
}

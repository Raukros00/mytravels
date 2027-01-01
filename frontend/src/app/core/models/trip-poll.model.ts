/**
 * Voti dentro il viaggio (#235, backend `/api/v1/trips/{tripId}/polls`): il posto per un pasto (`meal`, «Cena · da
 * decidere») o un sondaggio con opzioni di testo (`poll`, «Sintra o Cascais?»). Stessi nomi del `PollView` del server.
 */
export type TripPollKind = 'meal' | 'poll';
export type TripPollStatus = 'open' | 'closed' | 'decided';

export interface TripPollOption {
  id: string;
  position: number;
  /** Testo dell'opzione (sondaggio). */
  label: string | null;
  /** Posto del Food proposto (pasto). */
  placeId: string | null;
  placeName: string | null;
  proposedBy: string | null;
  votes: number;
  voters: string[];
  /** L'utente l'ha votata. */
  mine: boolean;
  /** Tra le più votate (con almeno un voto). */
  leading: boolean;
  winner: boolean;
}

export interface TripPoll {
  id: string;
  tripId: string;
  kind: TripPollKind;
  title: string | null;
  /** Giorno del viaggio (1 = primo), se il voto ne ha uno. */
  day: number | null;
  /** Data del giorno `yyyy-MM-dd`. */
  date: string | null;
  /** Pasto del voto (`lunch`, `dinner`…). */
  meal: string | null;
  /** Orario della tappa `HH:mm`. */
  startTime: string | null;
  status: TripPollStatus;
  /** Scadenza ISO-8601 (istante). */
  deadline: string | null;
  createdBy: string | null;
  canManage: boolean;
  options: TripPollOption[];
  tied: boolean;
  winnerOptionId: string | null;
  eligibleVoters: number;
  votedCount: number;
  pendingVoters: string[];
  /** Il voto dell'utente; null = non ha votato («voti che aspettano te»). */
  myOptionId: string | null;
  /** Ultimo «Ricordaglielo». */
  lastReminderAt?: string | null;
}

export interface TripPollList {
  polls: TripPoll[];
  /** Voti aperti in cui l'utente non ha ancora votato. */
  waitingForMe: number;
}

/** Nuovo voto del pasto: giorno, pasto, orario della tappa, scadenza facoltativa (default: regole del viaggio). */
export interface CreateMealPollRequest {
  kind: 'meal';
  day: number;
  meal: string;
  startTime?: string | null;
  deadline?: string | null;
  options: { placeId: string }[];
}

export interface PollRemindResponse {
  sent: number;
  lastReminderAt: string | null;
}

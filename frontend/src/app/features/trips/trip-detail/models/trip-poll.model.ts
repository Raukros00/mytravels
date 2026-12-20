/**
 * Voti del viaggio (#235, API `/api/v1/trips/{tripId}/polls`): il voto del pasto («Cena di stasera», posti del Food
 * proposti dai membri) e il sondaggio («Gita di domenica: Sintra o Cascais?»). Stessi campi del `PollView` del server.
 */
export type PollKind = 'meal' | 'poll';
export type PollStatus = 'open' | 'closed' | 'decided';

export interface PollOption {
  id: string;
  position: number;
  /** Testo dell'opzione (sondaggio) o nome del posto al momento della proposta. */
  label: string | null;
  placeId: string | null;
  placeName: string | null;
  /** Id di chi l'ha proposta («Proposta da Marco»). */
  proposedBy: string | null;
  votes: number;
  voters: string[];
  mine: boolean;
  leading: boolean;
  winner: boolean;
}

export interface TripPoll {
  id: string;
  tripId: string;
  kind: PollKind;
  title: string;
  day: number | null;
  /** Data del giorno (`yyyy-MM-dd`), se il voto ha un giorno. */
  date: string | null;
  meal: string | null;
  startTime: string | null;
  status: PollStatus;
  /** Istante ISO della chiusura. */
  deadline: string;
  createdBy: string;
  createdAt: string;
  closedAt: string | null;
  closedReason: string | null;
  /** L'utente può chiudere, riaprire, scegliere ed eliminare. */
  canManage: boolean;
  options: PollOption[];
  tied: boolean;
  winnerOptionId: string | null;
  eligibleVoters: number;
  votedCount: number;
  pendingVoters: string[];
  myOptionId: string | null;
  lastReminderAt: string | null;
  serverTime: string;
}

export interface TripPollList {
  polls: TripPoll[];
  waitingForMe: number;
}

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

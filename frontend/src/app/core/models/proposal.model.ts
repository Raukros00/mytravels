/**
 * Proposte con più mete e date in gara, voto per opzione e scadenza (#201, schermate #202–#204).
 * Rispecchia `ProposalDtos` del backend.
 */

/** Tipo di opzione: una meta o un intervallo di date. */
export type ProposalOptionKind = 'destination' | 'dates';

/** Stato della votazione: aperta, chiusa con un pareggio da risolvere, decisa (manca solo «Crea il viaggio»). */
export type ProposalStatus = 'open' | 'closed' | 'decided';

/** Perché si è chiusa: alla scadenza, a mano, per maggioranza (proposte senza scadenza). */
export type ProposalClosedReason = 'deadline' | 'manual' | 'majority';

/** Una meta in gara (testo libero o città scelta dai suggerimenti). */
export interface DestinationOptionRequest {
  destination: string;
  country?: string | null;
  countryCode?: string | null;
  destinationPlaceId?: string | null;
  destinationIntlName?: string | null;
  destinationLat?: number | null;
  destinationLng?: number | null;
  coverUrl?: string | null;
  coverCreditName?: string | null;
  coverCreditUrl?: string | null;
}

/** Date in gara, `yyyy-mm-dd`. */
export interface DatesOptionRequest {
  startDate: string;
  endDate: string;
}

export interface CreateProposalRequest {
  title: string;
  destinations: DestinationOptionRequest[];
  dates: DatesOptionRequest[];
  /** Fine della votazione, ISO-8601 con fuso. */
  deadline: string;
  notes?: string | null;
  budgetEstimate?: number | null;
  currency?: string | null;
}

/** Un'opzione con il conteggio dei voti dei membri attuali. */
export interface ProposalOption {
  id: string;
  kind: ProposalOptionKind;
  position: number;
  destination: string | null;
  country: string | null;
  countryCode: string | null;
  destinationPlaceId: string | null;
  destinationIntlName: string | null;
  destinationLat: number | null;
  destinationLng: number | null;
  coverUrl: string | null;
  coverCreditName: string | null;
  coverCreditUrl: string | null;
  startDate: string | null;
  endDate: string | null;
  votes: number;
  voterIds: string[];
  /** L'utente l'ha votata. */
  mine: boolean;
  /** È tra le più votate. */
  leading: boolean;
  /** È la vincente (votazione chiusa o decisa). */
  winner: boolean;
}

/** La votazione, come la restituisce `GET /api/v1/trips/{tripId}/proposal`. */
export interface ProposalView {
  tripId: string;
  groupId: string;
  title: string;
  status: ProposalStatus;
  /** Il viaggio è stato creato: non si cambia più nulla. */
  tripConfirmed: boolean;
  /** Null per le proposte nate prima del voto per opzione (vale la maggioranza). */
  deadline: string | null;
  createdAt: string | null;
  closedAt: string | null;
  closedReason: ProposalClosedReason | null;
  proposedBy: string | null;
  /** L'utente può chiudere, riaprire, scegliere e creare il viaggio. */
  canManage: boolean;
  destinations: ProposalOption[];
  dates: ProposalOption[];
  destinationTied: boolean;
  datesTied: boolean;
  winnerDestinationId: string | null;
  winnerDatesId: string | null;
  memberCount: number;
  votedCount: number;
  pendingMemberIds: string[];
  myDestinationOptionId: string | null;
  myDatesOptionId: string | null;
  lastReminderAt: string | null;
  /** Ora del server (gli e2e possono spostarla): per i calcoli sulla scadenza e sul promemoria. */
  now: string;
}

export interface RemindResponse {
  recipients: number;
  lastReminderAt: string | null;
}

/** Errore delle API delle proposte: `{code, message, field?, retryAfterSeconds?}`. */
export interface ProposalApiError {
  code?: string;
  message?: string;
  field?: string;
  retryAfterSeconds?: number;
}

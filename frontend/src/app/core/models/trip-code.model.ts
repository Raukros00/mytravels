import { JoinRequestStatus } from './invite.model';

/** Cosa può fare chi entra nel gruppo del viaggio (chiavi stabili del backend, tradotte dal frontend). */
export type TripCodePermission = 'view_itinerary' | 'edit_itinerary' | 'manage_expenses' | 'vote' | 'view_group_trips';

/** Anteprima del viaggio per chi ha il codice (#206): solo dati reali del viaggio e del suo gruppo. */
export interface TripCodePreview {
  tripId: string;
  title: string;
  destination: string;
  country: string | null;
  countryCode: string | null;
  startDate: string;
  endDate: string;
  coverUrl: string | null;
  coverCreditName: string | null;
  coverCreditUrl: string | null;
  decision: string | null;
  activityCount: number;
  placeToEatCount: number;
  /** Chi ha generato il codice (null se nel frattempo ha lasciato il gruppo). */
  invitedBy: { name: string; avatar?: string; color?: string; profileImage?: string | null } | null;
  group: { name: string; icon?: string | null; color?: string | null; memberCount: number };
  permissions: TripCodePermission[];
  /** Sempre vero: l'ingresso è una richiesta che un admin del gruppo approva. */
  requiresApproval: boolean;
  isMember: boolean;
  requestStatus: JoinRequestStatus | null;
  expiresAt: string;
}

/** Esito di «Chiedi di unirti»: `member` se si era già nel gruppo, `pending` con la richiesta inviata. */
export interface TripCodeJoinResult {
  status: 'member' | 'pending';
  tripId: string;
  groupId: string;
  requestId: string | null;
}

/** Codice attuale del viaggio, per i membri. `code` null = nessun codice generato. */
export interface TripJoinCode {
  code: string | null;
  createdAt: string | null;
  expiresAt: string | null;
  expired: boolean;
}

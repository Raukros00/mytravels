/** Saldi e promemoria di pagamento, ruoli e regole del viaggio (#237): stessi campi delle risposte del server. */

export interface TripDebt {
  from: string;
  to: string;
  amount: number;
  lastReminderAt: string | null;
  /** L'utente (creditore) può ricordarlo ora. */
  canRemind: boolean;
  retryAfterSeconds: number;
}

export interface TripBalances {
  tripId: string;
  currency: string;
  totalSpent: number;
  perPerson: number;
  myPaid: number;
  myShare: number;
  myBalance: number;
  owedToMe: number;
  owedToMeBy: number;
  iOwe: number;
  balances: { memberId: string; balance: number; former: boolean }[];
  debts: TripDebt[];
  serverTime: string;
}

export interface RemindAllResult {
  sent: { debtorId: string; amount: number; sentAt: string }[];
  skipped: { debtorId: string; retryAfterSeconds: number }[];
}

export type CrewRole = 'organizer' | 'treasurer';

export interface CrewMember {
  memberId: string;
  name: string;
  roles: CrewRole[];
  placesAdded: number;
  optionsProposed: number;
  paid: number;
}

export interface TripCrew {
  tripId: string;
  organizerId: string | null;
  treasurerId: string | null;
  members: CrewMember[];
}

export interface TripRules {
  tripId: string;
  splitEqually: boolean;
  autoCloseVotes: boolean;
  autoCloseHours: number;
  notifyOnProposals: boolean;
  canEdit: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
}

export type TripRulesChange = Partial<Pick<TripRules, 'splitEqually' | 'autoCloseVotes' | 'autoCloseHours' | 'notifyOnProposals'>>;

export interface GroupFoodStats {
  groupId: string;
  trips: number;
  triedPlaces: number;
  bookedPlaces: number;
}

import { todayIso } from '../utils/date.utils';

export type TripStatus = 'planning' | 'upcoming' | 'ongoing' | 'completed';

/** 'proposal' = still to be voted by the group; missing value means 'confirmed'. */
export type TripDecision = 'proposal' | 'confirmed';

export type ActivityCategory = 'monument' | 'museum' | 'nature' | 'experience' | 'shopping' | 'other';
export type FoodCategory = 'lunch' | 'dinner' | 'snack' | 'breakfast' | 'aperitivo';
export type PriceRange = '€' | '€€' | '€€€' | '€€€€';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface TripActivity {
  id: string;
  tripId: string;
  name: string;
  category: ActivityCategory;
  address: string;
  coordinates?: GeoPoint;
  ticketsRequired: boolean;
  ticketPrice?: number;
  currency?: string;
  bookingRequired: boolean;
  bookingUrl?: string;
  openingHours?: string;
  closingDays?: string;
  notes?: string;
  assignedDay?: number | null; // null = in backlog, number = assigned to Day X
  timeSlot?: string;          // testo libero, es. "10:00 - 12:00" o "mattina"
  /** Orari strutturati `HH:mm` (facoltativi): vedi core/utils/day-schedule.utils.ts. */
  startTime?: string | null;
  endTime?: string | null;
  /** Posizione nella giornata scelta dall'utente; assente = in base all'orario. */
  dayOrder?: number | null;
  isCompleted?: boolean;
  /** Saltata durante il viaggio ("Salta" nella guida della giornata, #103): da recuperare (#112). */
  isSkipped?: boolean;
}

export interface TripPlaceToEat {
  id: string;
  tripId: string;
  name: string;
  category: FoodCategory;
  priceRange: PriceRange;
  address: string;
  coordinates?: GeoPoint;
  specialties?: string;        // e.g. "Paella de marisco, tapas di polpo"
  bookingRequired: boolean;
  openingHours?: string;
  closingDays?: string;
  notes?: string;
  assignedDay?: number | null; // null = in backlog, number = Day X
  assignedMeal?: FoodCategory | null;
  timeSlot?: string;
  startTime?: string | null;
  endTime?: string | null;
  dayOrder?: number | null;
  isVisited?: boolean;
  /** Saltato durante il viaggio (vedi TripActivity.isSkipped). */
  isSkipped?: boolean;
  /** #236, solo lettura (li scrivono gli endpoint `…/booking` e `…/tried`): prenotato per N persone. */
  bookedFor?: number | null;
  /** #236: provato (tappa fatta oppure segnato a mano) e se segnato a mano. */
  tried?: boolean;
  triedManually?: boolean;
  /** #236: chi ha aggiunto il posto, deciso dal server. */
  addedBy?: string | null;
}

export interface FlightInfo {
  airline: string;
  flightNumber: string;
  departureAirport: string;
  departureCity: string;
  departureDateTime: string;
  arrivalAirport: string;
  arrivalCity: string;
  arrivalDateTime: string;
  terminal?: string;
  gate?: string;
  bookingReference?: string; // PNR
  baggageNotes?: string;
  notes?: string;
}

export interface FlightDetails {
  outboundFlight?: FlightInfo;
  returnFlight?: FlightInfo;
}

export interface AirportTransfer {
  recommendedOption: 'metro' | 'train' | 'bus' | 'taxi' | 'uber' | 'other';
  passRequired: boolean;
  passDetails?: string;       // e.g. "Abbonamento Hola BCN o T-Casual"
  specialTickets?: string;    // e.g. "Supplemento aeroporto €5.15"
  taxiVsUberAdvice?: string;  // e.g. "Taxi tariffa fissa €35 consigliato in 4 con valigie"
  estimatedCost?: string;
  estimatedDuration?: string;
  instructions?: string;
}

export interface AccommodationDetails {
  name: string;
  address: string;
  coordinates?: GeoPoint;
  checkInDate?: string;
  checkInTime?: string;
  checkOutDate?: string;
  checkOutTime?: string;
  bookingCode?: string;
  phoneOrContact?: string;
  notes?: string;             // e.g. "Tassa di soggiorno €4/notte, deposito bagagli gratuito"
}

export type BudgetCategory = 'transport' | 'accommodation' | 'food' | 'activities' | 'other';

/** 'settlement' = payment from `paidBy` to the single member in `splitAmong` (not a real expense). */
export type ExpenseType = 'expense' | 'settlement';

/** A shared expense of the trip (Splitwise-style). Amounts are in the trip currency. */
export interface TripExpense {
  id: string;
  tripId: string;
  title: string;
  amount: number;
  category: BudgetCategory;
  date: string; // YYYY-MM-DD
  paidBy: string; // member id
  splitAmong: string[]; // member ids
  /** Share owed by each participant; always sums to `amount`. */
  shares: Record<string, number>;
  type?: ExpenseType; // missing = 'expense'
  notes?: string;
}

/** Mezzo per arrivare alla prima tappa della giornata (#181). */
export type DayStartTravelMode = 'driving' | 'transit' | 'walking';

/** Punto di partenza di una giornata (#181): casa, aeroporto, hotel…; condiviso dal gruppo. */
export interface TripDayStart {
  id?: string;
  tripId?: string;
  /** Giorno dell'itinerario (1 = primo giorno). */
  day: number;
  name: string;
  address: string;
  coordinates?: GeoPoint | null;
  travelMode: DayStartTravelMode;
}

export interface Trip {
  id: string;
  groupId: string;
  title: string;
  destination: string;
  country: string;
  /** Nazione ISO 3166-1 alpha-2 (es. "ES"), per i badge del Profilo (#123); può mancare. */
  countryCode?: string | null;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  coverUrl: string;
  /** Credito del fotografo per le copertine Unsplash. */
  coverCreditName?: string | null;
  coverCreditUrl?: string | null;
  /** Città scelta dai suggerimenti (GeoNames): id, nome internazionale e coordinate. */
  destinationPlaceId?: string | null;
  destinationIntlName?: string | null;
  destinationLat?: number | null;
  destinationLng?: number | null;
  status: TripStatus;
  decision?: TripDecision;
  proposedBy?: string; // user id, only for proposals
  votes?: string[];    // ids of members who voted in favour
  budgetEstimate?: number;
  currency: string;
  tags: string[];
  notes?: string;
  createdAt: string;
  
  // Advanced features
  activities?: TripActivity[];
  placesToEat?: TripPlaceToEat[];
  flights?: FlightDetails;
  transfers?: AirportTransfer;
  accommodation?: AccommodationDetails;
  expenses?: TripExpense[];
  /** Punti di partenza delle giornate (#181), al massimo uno per giorno. */
  dayStarts?: TripDayStart[];
}

export interface CreateTripDto {
  groupId: string;
  title: string;
  destination: string;
  country: string;
  /** Nazione ISO 3166-1 alpha-2 (es. "ES"), per i badge del Profilo (#123); può mancare. */
  countryCode?: string | null;
  startDate: string;
  endDate: string;
  coverUrl: string;
  /** Credito del fotografo per le copertine Unsplash. */
  coverCreditName?: string | null;
  coverCreditUrl?: string | null;
  /** Città scelta dai suggerimenti (GeoNames): id, nome internazionale e coordinate. */
  destinationPlaceId?: string | null;
  destinationIntlName?: string | null;
  destinationLat?: number | null;
  destinationLng?: number | null;
  budgetEstimate?: number;
  currency: string;
  tags: string[];
  notes?: string;
  asProposal?: boolean;
}

/** Timeline status derived from the dates, so it never gets stale. */
export function deriveTripStatus(trip: Pick<Trip, 'startDate' | 'endDate'>, now = new Date()): TripStatus {
  const today = todayIso(now);
  if (trip.endDate < today) return 'completed';
  if (trip.startDate <= today) return 'ongoing';
  return 'upcoming';
}

export function isProposal(trip: Pick<Trip, 'decision'>): boolean {
  return trip.decision === 'proposal';
}

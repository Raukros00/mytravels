import { Trip, isProposal } from '../../../core/models/trip.model';
import { LoadStatus } from '../../../core/models/load-status.model';

/**
 * Funzioni pure della home «I tuoi viaggi» (#192): in che sezione sta un viaggio, giorni mancanti,
 * intervalli di date nel formato del design («12 – 16 novembre», «30 dic – 2 gen»).
 */

/** Il minimo di un viaggio che serve per smistarlo nelle sezioni. */
export type HomeTrip = Pick<Trip, 'startDate' | 'endDate' | 'decision'>;

export interface HomeSections<T extends HomeTrip> {
  /** Viaggio in corso oggi (se più di uno, il più recente). */
  ongoing: T | null;
  /** Proposte ancora da votare. */
  proposals: T[];
  /** Confermati che devono ancora partire, dal più vicino. */
  upcoming: T[];
  /** Finiti, dal più recente. */
  past: T[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Giorni di calendario tra due date `yyyy-mm-dd` (b - a), senza effetti di ora legale. */
export function daysBetween(a: string, b: string): number {
  const toUtc = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

/** Smista i viaggi nelle sezioni della home, in base alla data di oggi (`yyyy-mm-dd`). */
export function splitHomeSections<T extends HomeTrip>(trips: readonly T[], today: string): HomeSections<T> {
  const proposals = trips.filter(isProposal);
  const confirmed = trips.filter(t => !isProposal(t));
  const ongoing = confirmed
    .filter(t => t.startDate <= today && today <= t.endDate)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? null;
  return {
    ongoing,
    proposals: [...proposals].sort((a, b) => a.startDate.localeCompare(b.startDate)),
    upcoming: confirmed.filter(t => t.startDate > today).sort((a, b) => a.startDate.localeCompare(b.startDate)),
    past: confirmed.filter(t => t.endDate < today).sort((a, b) => b.endDate.localeCompare(a.endDate)),
  };
}

/** Giorno del viaggio in corso e totale: 12–16 novembre al 14 → { day: 3, total: 5 }. */
export function tripDayOf(startDate: string, endDate: string, today: string): { day: number; total: number } {
  const total = daysBetween(startDate, endDate) + 1;
  const day = Math.min(Math.max(daysBetween(startDate, today) + 1, 1), total);
  return { day, total };
}

const MONTH_LONG = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const MONTH_SHORT = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

function parts(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m: m - 1, d };
}

/**
 * Intervallo di date come nel design: nello stesso mese «12 – 16 novembre», tra mesi diversi
 * «30 dic – 2 gen». Un solo giorno: «12 novembre». Date mancanti: stringa vuota.
 */
export function formatTripRange(startDate: string, endDate: string): string {
  if (!startDate) return '';
  const s = parts(startDate);
  if (!endDate || endDate === startDate) return `${s.d} ${MONTH_LONG[s.m]}`;
  const e = parts(endDate);
  if (s.y === e.y && s.m === e.m) return `${s.d} – ${e.d} ${MONTH_LONG[e.m]}`;
  return `${s.d} ${MONTH_SHORT[s.m]} – ${e.d} ${MONTH_SHORT[e.m]}`;
}

/** Mese di un viaggio passato: «marzo», con l'anno se non è quello corrente («marzo 2025»). */
export function formatPastMonth(endDate: string, today: string): string {
  const e = parts(endDate);
  const month = MONTH_LONG[e.m];
  return e.y === parts(today).y ? month : `${month} ${e.y}`;
}

/** Quanti locali/posti sono stati provati in un viaggio (tappe fatte e ristoranti visitati). Zero se i dati non ci sono. */
export function triedPlacesCount(trip: Pick<Trip, 'activities' | 'placesToEat'>): number {
  return (trip.activities ?? []).filter(a => a.isCompleted).length
    + (trip.placesToEat ?? []).filter(p => p.isVisited).length;
}

/** Quante proposte l'utente non ha ancora votato. */
export function proposalsToVote(trips: readonly Pick<Trip, 'votes'>[], userId: string | null | undefined): number {
  if (!userId) return 0;
  return trips.filter(t => !(t.votes ?? []).includes(userId)).length;
}

/**
 * Prossima tappa di oggi con un orario: attività e ristoranti del giorno `day` (1 = primo giorno) non ancora fatti
 * né saltati, con `startTime` (`HH:mm`) da `nowHm` in poi. Null se non ce n'è.
 */
export function nextStopToday(
  trip: Pick<Trip, 'activities' | 'placesToEat'>, day: number, nowHm: string
): { time: string; name: string } | null {
  const stops = [
    ...(trip.activities ?? []).map(a => ({ name: a.name, day: a.assignedDay, time: a.startTime, closed: a.isCompleted || a.isSkipped })),
    ...(trip.placesToEat ?? []).map(p => ({ name: p.name, day: p.assignedDay, time: p.startTime, closed: p.isVisited || p.isSkipped })),
  ]
    .filter(s => s.day === day && !s.closed && !!s.time && s.time >= nowHm)
    .sort((a, b) => a.time!.localeCompare(b.time!));
  return stops.length ? { time: stops[0].time!, name: stops[0].name } : null;
}

// ── Stati della lista (#194) ──────────────────────────────────────────────

/** Cosa mostra la home: scheletri, errore, primo accesso (nessun viaggio) o le sezioni. */
export type HomeView = 'loading' | 'error' | 'empty' | 'content';

/**
 * Stato complessivo di più caricamenti: basta uno in corso (o non ancora partito) per dire «in corso»;
 * finiti tutti, basta un errore per dire «errore». Nessun caricamento = «caricato».
 */
export function combineLoad(statuses: readonly LoadStatus[]): LoadStatus {
  if (statuses.some(s => s === 'loading' || s === 'idle')) return 'loading';
  if (statuses.includes('error')) return 'error';
  return 'loaded';
}

/**
 * Quale stato della home mostrare. I viaggi già salvati sul dispositivo si mostrano sempre (anche offline o se
 * l'aggiornamento fallisce); senza viaggi: scheletri finché gruppi e viaggi non sono arrivati, poi l'errore se
 * qualcosa è fallito, altrimenti il primo accesso.
 */
export function homeView(hasTrips: boolean, groups: LoadStatus, trips: readonly LoadStatus[]): HomeView {
  if (hasTrips) return 'content';
  const all = combineLoad([groups, ...trips]);
  if (all === 'loading') return 'loading';
  return all === 'error' ? 'error' : 'empty';
}

import { TripCodePermission } from '../../../core/models/trip-code.model';

/**
 * Funzioni pure di «Unisciti con un codice» (#207): errori del backend, avviso sulle date sovrapposte,
 * date brevi in italiano e inglese, permessi da mostrare nell'anteprima.
 * Date sempre `yyyy-mm-dd` di calendario (niente ore né fusi).
 */

export type JoinLang = 'it' | 'en';

/** Tipo d'errore mostrato sulla schermata del codice. */
export type TripCodeErrorKind = 'invalid' | 'expired' | 'locked' | 'malformed' | 'offline' | 'generic';

export interface TripCodeError {
  kind: TripCodeErrorKind;
  /** Tentativi rimasti prima del blocco (codice errato o scaduto), se il server lo dice. */
  attemptsLeft: number | null;
  /** Secondi di attesa (blocco), se il server lo dice. */
  retryAfterSeconds: number | null;
}

/** Il minimo di una risposta d'errore HTTP (HttpErrorResponse o simili). */
export interface HttpErrorLike {
  status?: number;
  error?: unknown;
  headers?: { get(name: string): string | null } | null;
}

const toCount = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;

/**
 * Traduce l'errore del backend (`{code, message, attemptsLeft?, retryAfterSeconds?}`) nel tipo da mostrare.
 * Si guarda prima il `code`, poi lo status, così un proxy che risponde senza corpo dà comunque un messaggio giusto.
 */
export function parseTripCodeError(err: HttpErrorLike | null | undefined): TripCodeError {
  const body = (err?.error && typeof err.error === 'object' ? err.error : {}) as Record<string, unknown>;
  const status = err?.status ?? 0;
  const code = typeof body['code'] === 'string' ? body['code'] : '';
  const attemptsLeft = toCount(body['attemptsLeft']);
  let retryAfterSeconds = toCount(body['retryAfterSeconds']);
  if (retryAfterSeconds === null) {
    const header = Number(err?.headers?.get?.('Retry-After'));
    retryAfterSeconds = Number.isFinite(header) && header > 0 ? Math.floor(header) : null;
  }

  let kind: TripCodeErrorKind;
  if (code === 'TRIP_CODE_INVALID') kind = 'invalid';
  else if (code === 'TRIP_CODE_EXPIRED') kind = 'expired';
  else if (code === 'TRIP_CODE_LOCKED') kind = 'locked';
  else if (code === 'TRIP_CODE_MALFORMED') kind = 'malformed';
  else if (status === 0 || status === 504) kind = 'offline';
  else if (status === 404) kind = 'invalid';
  else if (status === 410) kind = 'expired';
  else if (status === 429) kind = 'locked';
  else if (status === 400) kind = 'malformed';
  else kind = 'generic';

  return { kind, attemptsLeft, retryAfterSeconds };
}

/** Minuti di attesa da mostrare, arrotondati per eccesso e almeno 1 («riprova tra 10 minuti»). */
export function retryMinutes(seconds: number | null | undefined): number {
  const s = typeof seconds === 'number' && Number.isFinite(seconds) ? seconds : 0;
  return Math.max(1, Math.ceil(s / 60));
}

/** Viaggio dell'utente, il minimo per l'avviso sulle date. */
export interface TripDates {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  /** I viaggi solo proposti non contano: non sono ancora decisi. */
  confirmed?: boolean;
}

/**
 * Primo viaggio (per data di partenza) dell'utente che si sovrappone alle date `start`–`end`,
 * escluso il viaggio stesso (`excludeId`). Gli estremi contano: tornare il giorno in cui l'altro parte è sovrapposto.
 * Date mancanti o rovesciate: nessun avviso.
 */
export function findOverlappingTrip<T extends TripDates>(
  trips: readonly T[], start: string | null | undefined, end: string | null | undefined, excludeId?: string | null,
): T | null {
  if (!start || !end || end < start) return null;
  const overlapping = trips
    .filter(t => t.id !== excludeId && t.confirmed !== false)
    .filter(t => !!t.startDate && !!t.endDate && t.startDate <= t.endDate)
    .filter(t => t.startDate <= end && start <= t.endDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  return overlapping[0] ?? null;
}

const MONTHS: Record<JoinLang, readonly string[]> = {
  it: ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

function parts(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m: m - 1, d };
}

/** Giorno breve: «30 dic» / «Dec 30». */
export function shortDay(iso: string, lang: JoinLang = 'it'): string {
  const { m, d } = parts(iso);
  const month = MONTHS[lang][m] ?? '';
  return lang === 'en' ? `${month} ${d}` : `${d} ${month}`;
}

/**
 * Intervallo breve: «30 dic – 2 gen», «6 – 9 feb», «6 feb» (un giorno solo).
 * In inglese «Dec 30 – Jan 2», «Feb 6 – 9». Senza anno, come nel design.
 */
export function shortRange(start: string, end: string | null | undefined, lang: JoinLang = 'it'): string {
  if (!end || end === start) return shortDay(start, lang);
  const s = parts(start);
  const e = parts(end);
  if (s.y === e.y && s.m === e.m) return lang === 'en' ? `${shortDay(start, lang)} – ${e.d}` : `${s.d} – ${shortDay(end, lang)}`;
  return `${shortDay(start, lang)} – ${shortDay(end, lang)}`;
}

/**
 * Permessi da elencare in «Potrai…», nell'ordine in cui interessano di più a chi entra.
 * «Vedere l'itinerario» si omette se si può già modificarlo.
 */
const PERMISSION_ORDER: readonly TripCodePermission[] = ['vote', 'manage_expenses', 'edit_itinerary', 'view_itinerary', 'view_group_trips'];

export function permissionKeys(permissions: readonly string[] | null | undefined): TripCodePermission[] {
  const set = new Set(permissions ?? []);
  return PERMISSION_ORDER.filter(p => set.has(p) && !(p === 'view_itinerary' && set.has('edit_itinerary')));
}

/** Elenco leggibile: «a», «a e b», «a, b e c» (con la congiunzione della lingua). */
export function joinList(items: readonly string[], and: string): string {
  const list = items.filter(Boolean);
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} ${and} ${list[list.length - 1]}`;
}

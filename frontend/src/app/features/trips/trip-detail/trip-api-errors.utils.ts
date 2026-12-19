/**
 * Errori delle API del viaggio (voti #235, prenotati/provati #236, promemoria e regole #237) → chiave di traduzione
 * `trip.errors.<CODICE>`; i codici non previsti diventano `trip.errors.generic` (mai il messaggio tecnico).
 */
const KNOWN_CODES: ReadonlySet<string> = new Set([
  'POLL_CLOSED',
  'POLL_NOT_FOUND',
  'POLL_OPTION_NOT_FOUND',
  'POLL_OPTION_DUPLICATE',
  'POLL_TOO_MANY_OPTIONS',
  'POLL_MEAL_ALREADY_OPEN',
  'POLL_AUTHOR_ONLY',
  'POLL_OPTION_FORBIDDEN',
  'POLL_REMINDER_TOO_SOON',
  'POLL_STILL_OPEN',
  'POLL_NOT_TIED',
  'POLL_CHOICE_INVALID',
  'POLL_PLACE_NOT_FOUND',
  'PLACE_NOT_FOUND',
  'PLACE_TRIED_BY_VISIT',
  'PAYMENT_NOTHING_OWED',
  'PAYMENT_REMINDER_TOO_SOON',
  'TRIP_RULES_FORBIDDEN',
  'TRIP_RULES_INVALID'
]);

export interface ApiErrorInfo {
  status: number;
  code: string | null;
  field: string | null;
}

/** Stato, codice e campo di un errore HTTP (o di qualunque cosa sia arrivata). */
export function apiErrorInfo(err: unknown): ApiErrorInfo {
  const e = (err ?? {}) as { status?: unknown; error?: unknown };
  const body = (e.error && typeof e.error === 'object' ? e.error : {}) as { code?: unknown; field?: unknown };
  return {
    status: typeof e.status === 'number' ? e.status : 0,
    code: typeof body.code === 'string' ? body.code : null,
    field: typeof body.field === 'string' ? body.field : null
  };
}

/** Chiave di traduzione per il toast d'errore. */
export function apiErrorKey(err: unknown): string {
  const { status, code } = apiErrorInfo(err);
  if (code && KNOWN_CODES.has(code)) return `trip.errors.${code}`;
  if (status === 0) return 'trip.errors.network';
  return 'trip.errors.generic';
}

/**
 * Funzioni pure delle proposte (#202–#204): scadenza della votazione (ora locale del dispositivo, inviata al server
 * con il fuso), testi delle schermate. Le date delle opzioni sono `yyyy-mm-dd` di calendario.
 */

const MONTH_LONG = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const WEEKDAY_LONG = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

const pad = (n: number): string => String(Math.abs(Math.trunc(n))).padStart(2, '0');
const capitalize = (s: string): string => (s ? s.charAt(0).toLocaleUpperCase('it-IT') + s.slice(1) : s);

/** Mete e date in gara: da 1 a 6 per tipo (regola del backend). */
export const MAX_OPTIONS = 6;
/** La votazione dura al massimo 90 giorni. */
export const MAX_DEADLINE_DAYS = 90;
/** Margine per la scadenza minima: il tempo di inviare la proposta. */
const MIN_DEADLINE_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Ore e minuti locali, «21:00». */
export function formatTime(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Istante ISO-8601 con il fuso del dispositivo, come lo vuole il backend: `2026-12-20T21:00:00+01:00`.
 * (Non si usa `toISOString()` così nei log e nelle richieste resta leggibile l'ora scelta dall'utente.)
 */
export function toOffsetIso(date: Date): string {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    + `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    + `${sign}${pad(offset / 60)}:${pad(offset % 60)}`;
}

/** Valore di un `<input type="datetime-local">`: `yyyy-mm-ddTHH:mm` in ora locale. */
export function toLocalInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${formatTime(date)}`;
}

/** Scadenza proposta: dopodomani alle 21:00 (come nel design: proposta il venerdì, si vota fino a domenica sera). */
export function defaultDeadline(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 21, 0, 0, 0);
}

/** Limiti del selettore della scadenza, nel formato di `datetime-local`. */
export function deadlineBounds(now: Date): { min: string; max: string } {
  return {
    min: toLocalInputValue(new Date(now.getTime() + MIN_DEADLINE_MS)),
    max: toLocalInputValue(new Date(now.getTime() + MAX_DEADLINE_DAYS * DAY_MS - MIN_DEADLINE_MS)),
  };
}

export type DeadlineError = 'missing' | 'past' | 'too-far' | null;

/** Errore della scadenza rispetto a `now` (stesse regole del backend, con un margine per l'invio). */
export function deadlineError(deadline: Date | null, now: Date): DeadlineError {
  if (!deadline || Number.isNaN(deadline.getTime())) return 'missing';
  if (deadline.getTime() < now.getTime() + MIN_DEADLINE_MS) return 'past';
  if (deadline.getTime() > now.getTime() + MAX_DEADLINE_DAYS * DAY_MS) return 'too-far';
  return null;
}

/** Testo dell'errore della scadenza, null se va bene. */
export function deadlineErrorText(error: DeadlineError): string | null {
  switch (error) {
    case 'missing': return 'Scegli fino a quando si vota.';
    case 'past': return 'La scadenza deve essere tra qualche minuto almeno: scegli un\'ora più avanti.';
    case 'too-far': return `Si può votare al massimo per ${MAX_DEADLINE_DAYS} giorni: scegli una data più vicina.`;
    default: return null;
  }
}

/** «Domenica 20 dicembre, 21:00»; con l'anno se non è quello di `now`. */
export function formatDeadlineLong(deadline: Date, now: Date): string {
  const year = deadline.getFullYear() === now.getFullYear() ? '' : ` ${deadline.getFullYear()}`;
  return `${capitalize(WEEKDAY_LONG[deadline.getDay()])} ${deadline.getDate()} ${MONTH_LONG[deadline.getMonth()]}${year}, ${formatTime(deadline)}`;
}

/** Elenco con «o»: «Lecce», «Lecce o Ostuni», «Lecce, Polignano o Ostuni». */
export function joinOr(names: readonly string[]): string {
  const list = names.map(n => n.trim()).filter(Boolean);
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} o ${list[list.length - 1]}`;
}

/** Nome proposto per la proposta finché l'utente non ne scrive uno: le mete in gara, tagliate a `max` caratteri. */
export function suggestedTitle(names: readonly string[], max: number): string {
  const text = joinOr(names);
  return text.length <= max ? text : `${text.slice(0, Math.max(max - 1, 0)).trimEnd()}…`;
}

/** Aggiunge un intervallo di date se non c'è già lo stesso. */
export function addUniqueRange<T extends { startDate: string; endDate: string }>(list: readonly T[], item: T): T[] {
  if (list.some(r => r.startDate === item.startDate && r.endDate === item.endDate)) return [...list];
  return [...list, item];
}

/** Sottotitolo della schermata: chi vota (il gruppo scelto). */
export function votersSentence(groupName: string | null): string {
  return groupName
    ? `Aggiungi le opzioni: chi è in ${groupName} vota entro la scadenza.`
    : 'Aggiungi le opzioni: il gruppo vota entro la scadenza.';
}

/** «4 persone con te», «Solo tu». `members` include l'utente. */
export function membersWithYou(members: number): string {
  const others = members - 1;
  if (others <= 0) return 'Solo tu, per ora';
  return `${members} persone con te`;
}

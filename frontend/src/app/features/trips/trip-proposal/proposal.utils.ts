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

// ── Votazione (#203) ─────────────────────────────────────────────────────────────────────────

const WEEKDAY_SHORT = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
const MONTH_SHORT = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

const sameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/**
 * Scadenza breve per l'etichetta «Si vota fino a…»: «oggi, 21:00», «domani, 21:00», «dom 20, 21:00»;
 * con il mese se non è quello di `now` («dom 3 gen, 21:00») e l'anno se è un altro anno.
 */
export function formatDeadlineShort(deadline: Date, now: Date): string {
  const time = formatTime(deadline);
  if (sameDay(deadline, now)) return `oggi, ${time}`;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (sameDay(deadline, tomorrow)) return `domani, ${time}`;
  const day = `${WEEKDAY_SHORT[deadline.getDay()]} ${deadline.getDate()}`;
  const sameMonth = deadline.getMonth() === now.getMonth() && deadline.getFullYear() === now.getFullYear();
  const month = sameMonth ? '' : ` ${MONTH_SHORT[deadline.getMonth()]}`;
  const year = deadline.getFullYear() === now.getFullYear() ? '' : ` ${deadline.getFullYear()}`;
  return `${day}${month}${year}, ${time}`;
}

/** «3 su 4 hanno votato», «1 su 4 ha votato», «Hanno votato tutti», «Nessuno ha ancora votato». */
export function votedText(voted: number, total: number): string {
  if (total > 0 && voted >= total) return total === 1 ? 'Hai votato' : 'Hanno votato tutti';
  if (voted <= 0) return 'Nessuno ha ancora votato';
  return `${voted} su ${total} ${voted === 1 ? 'ha' : 'hanno'} votato`;
}

/** Larghezza della barra di un'opzione: i suoi voti su quanti hanno votato (0–100). */
export function votePercent(votes: number, votedCount: number): number {
  if (votedCount <= 0 || votes <= 0) return 0;
  return Math.min(100, Math.round((votes / votedCount) * 100));
}

/** «Manca Luca.», «Mancano Luca e Sara.», oltre tre nomi «Mancano Luca, Sara, Marco e altre 2 persone.». */
export function pendingText(names: readonly string[]): string {
  const list = names.map(n => n.trim()).filter(Boolean);
  if (!list.length) return '';
  if (list.length === 1) return `Manca ${list[0]}.`;
  if (list.length <= 3) return `Mancano ${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}.`;
  const rest = list.length - 3;
  return `Mancano ${list.slice(0, 3).join(', ')} e ${rest === 1 ? 'un\'altra persona' : `altre ${rest} persone`}.`;
}

/** Il minimo di un'opzione per i testi. */
export interface OptionText {
  kind: 'destination' | 'dates';
  destination: string | null;
  startDate: string | null;
  endDate: string | null;
}

/** Nome di un'opzione: la meta, o le date con `formatRange` (es. «24 – 26 aprile» come nella home). */
export function optionLabel(option: OptionText, formatRange: (start: string, end: string) => string): string {
  if (option.kind === 'destination') return option.destination ?? '';
  return option.startDate ? formatRange(option.startDate, option.endDate ?? option.startDate) : '';
}

/** Scelta in corso nella schermata di voto: un'opzione per tipo (null = nessuna). */
export interface VoteSelection {
  destination: string | null;
  dates: string | null;
}

/** Il minimo della votazione per decidere cosa votare. */
export interface VoteShape {
  destinations: readonly { id: string }[];
  dates: readonly { id: string }[];
}

/**
 * Tipi su cui il voto manca: vanno votati i tipi con almeno due opzioni (stessa regola del backend per chi «ha
 * votato»). Un tipo con una sola opzione non chiede scelta: si vota quella.
 */
export function missingVoteKinds(shape: VoteShape, selection: VoteSelection): ('destination' | 'dates')[] {
  const missing: ('destination' | 'dates')[] = [];
  if (shape.destinations.length > 1 && !selection.destination) missing.push('destination');
  if (shape.dates.length > 1 && !selection.dates) missing.push('dates');
  return missing;
}

/**
 * Id da mandare con il voto: la scelta per ogni tipo; per un tipo con una sola opzione, quella (è l'unica in gara,
 * così il voto conta anche lì). Al massimo uno per tipo.
 */
export function voteOptionIds(shape: VoteShape, selection: VoteSelection): string[] {
  const pick = (options: readonly { id: string }[], chosen: string | null) =>
    chosen && options.some(o => o.id === chosen) ? chosen : options.length === 1 ? options[0].id : null;
  return [pick(shape.destinations, selection.destination), pick(shape.dates, selection.dates)]
    .filter((id): id is string => !!id);
}

/** Intervallo del promemoria: uno ogni ora per proposta. */
export const REMINDER_INTERVAL_MS = 60 * 60 * 1000;

/** Vero se «Ricordaglielo» si può usare adesso (`now` è l'ora del server). */
export function canRemindNow(lastReminderAt: string | null, now: string): boolean {
  if (!lastReminderAt) return true;
  return Date.parse(now) - Date.parse(lastReminderAt) >= REMINDER_INTERVAL_MS;
}

// ── Votazione chiusa: pareggio e decisione (#204) ────────────────────────────────────────────

/** Le opzioni a pari merito di un tipo: i nomi e i voti (uguali per tutte). */
export interface TieGroup {
  labels: readonly string[];
  votes: number;
}

const votesWord = (n: number): string => (n === 1 ? '1 voto' : `${n} voti`);

/** «Lecce e Polignano hanno 2 voti», «Lecce, Bari e Ostuni non hanno voti». */
function tiePhrase(tie: TieGroup): string {
  // Dopo la chiusura qualcuno può aver lasciato il gruppo (i suoi voti non contano più): resta una sola in testa.
  if (tie.labels.length === 1) return `ora è in testa ${tie.labels[0]} con ${votesWord(tie.votes)}`;
  const names = `${tie.labels.slice(0, -1).join(', ')} e ${tie.labels[tie.labels.length - 1]}`;
  return tie.votes > 0 ? `${names} hanno ${votesWord(tie.votes)}` : `${names} non hanno voti`;
}

/**
 * Testo del pareggio, calcolato dai dati (#204): «Pareggio sulla meta: Lecce e Polignano hanno 2 voti.»,
 * «Pareggio sulle date: …», con entrambi i tipi «Pareggio sulla meta (Lecce e Bari hanno 1 voto) e sulle date (…).».
 * Stringa vuota se non c'è pareggio.
 */
export function tieMessage(destination: TieGroup | null, dates: TieGroup | null): string {
  if (destination && dates) return `Pareggio sulla meta (${tiePhrase(destination)}) e sulle date (${tiePhrase(dates)}).`;
  if (destination) return `Pareggio sulla meta: ${tiePhrase(destination)}.`;
  if (dates) return `Pareggio sulle date: ${tiePhrase(dates)}.`;
  return '';
}

/**
 * Chi risolve il pareggio: l'utente stesso se può, altrimenti chi ha creato la proposta (per nome) o, se ha lasciato
 * il gruppo, un admin.
 */
export function chooserText(canManage: boolean, authorName: string | null): string {
  if (canManage) return 'Scegli tu tra le opzioni a pari merito, o riapri il voto.';
  if (authorName) return `Sceglie ${authorName}, che ha creato la proposta, o riapre il voto.`;
  return 'Sceglie un admin del gruppo, o riapre il voto.';
}

/** «Lecce, 24 – 26 aprile · hanno votato tutti», «… · hanno votato 3 su 4», «… · nessuno ha votato». */
export function decidedSummary(destination: string, dates: string, voted: number, total: number): string {
  const what = [destination, dates].filter(Boolean).join(', ');
  let who: string;
  if (total > 0 && voted >= total) who = total === 1 ? 'hai votato tu' : 'hanno votato tutti';
  else if (voted <= 0) who = 'nessuno ha votato';
  else who = `${voted === 1 ? 'ha' : 'hanno'} votato ${voted} su ${total}`;
  return `${what} · ${who}`;
}

/** Chi crea il viaggio deciso, per chi non può farlo: «Il viaggio lo crea Sofia: vi arriva una notifica.». */
export function creatorText(authorName: string | null): string {
  return authorName
    ? `Il viaggio lo crea ${authorName}, che ha proposto il voto: vi arriva una notifica.`
    : 'Il viaggio lo crea un admin del gruppo: vi arriva una notifica.';
}

import { TripDraft } from './trip-wizard.model';
import { daysBetween } from '../trip-list/trip-home.utils';

/**
 * Funzioni pure del flusso «Crea da zero» (#195): calendario del passo «Quando», scelta dell'intervallo,
 * testi di riepilogo delle date e delle mete. Date sempre `yyyy-mm-dd` di calendario (niente ore né fusi).
 */

const MONTH_LONG = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const MONTH_SHORT = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
/** Giorni della settimana da domenica (come `Date.getUTCDay()`). */
const WEEKDAY_SHORT = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
const WEEKDAY_LONG = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

const pad = (n: number): string => String(n).padStart(2, '0');

function parts(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m: m - 1, d };
}

function weekday(iso: string): number {
  const { y, m, d } = parts(iso);
  return new Date(Date.UTC(y, m, d)).getUTCDay();
}

const capitalize = (s: string): string => (s ? s.charAt(0).toLocaleUpperCase('it-IT') + s.slice(1) : s);

/** Mese di calendario: anno e mese da 0 (gennaio) a 11. */
export interface CalendarMonth {
  year: number;
  month: number;
}

/** Una cella del calendario: `null` per i posti vuoti prima del primo del mese. */
export interface CalendarDay {
  iso: string;
  day: number;
  /** Giorno già passato: non si può scegliere. */
  past: boolean;
}

/** Mese che contiene la data `iso`. */
export function monthOf(iso: string): CalendarMonth {
  const { y, m } = parts(iso);
  return { year: y, month: m };
}

/** Mese spostato di `delta` (anche negativo). */
export function shiftMonth(month: CalendarMonth, delta: number): CalendarMonth {
  const index = month.year * 12 + month.month + delta;
  return { year: Math.floor(index / 12), month: ((index % 12) + 12) % 12 };
}

/** Vero se `a` viene prima di `b`. */
export function isMonthBefore(a: CalendarMonth, b: CalendarMonth): boolean {
  return a.year * 12 + a.month < b.year * 12 + b.month;
}

/** «Febbraio 2027». */
export function monthTitle(month: CalendarMonth): string {
  return `${capitalize(MONTH_LONG[month.month])} ${month.year}`;
}

/**
 * Celle del calendario di un mese, con la settimana che parte da lunedì: prima i posti vuoti (`null`)
 * fino al giorno della settimana del primo del mese, poi i giorni. `today` segna i giorni passati.
 */
export function monthGrid(month: CalendarMonth, today: string): (CalendarDay | null)[] {
  const first = `${month.year}-${pad(month.month + 1)}-01`;
  const leading = (weekday(first) + 6) % 7; // lunedì = 0
  const length = new Date(Date.UTC(month.year, month.month + 1, 0)).getUTCDate();
  const cells: (CalendarDay | null)[] = Array.from({ length: leading }, () => null);
  for (let day = 1; day <= length; day++) {
    const iso = `${month.year}-${pad(month.month + 1)}-${pad(day)}`;
    cells.push({ iso, day, past: iso < today });
  }
  return cells;
}

/** Scelta dell'intervallo sul calendario: partenza, ritorno e l'eventuale ritorno sbagliato (prima della partenza). */
export interface RangePick {
  start: string | null;
  end: string | null;
  /** Ritorno toccato prima della partenza: resta segnato in rosso finché non si corregge. */
  invalidEnd: string | null;
}

export const EMPTY_RANGE: RangePick = { start: null, end: null, invalidEnd: null };

/**
 * Tocco di un giorno sul calendario:
 * - senza partenza, o con partenza e ritorno già scelti, il giorno diventa la nuova partenza;
 * - con la sola partenza, un giorno uguale o successivo diventa il ritorno, uno precedente è un ritorno non valido
 *   (lo si mostra come errore, come nel design «Quando · errore»).
 */
export function pickDay(range: RangePick, iso: string): RangePick {
  if (!range.start || range.end) return { start: iso, end: null, invalidEnd: null };
  if (iso < range.start) return { ...range, invalidEnd: iso };
  return { start: range.start, end: iso, invalidEnd: null };
}

/** Posizione di un giorno rispetto all'intervallo scelto, per disegnarlo. */
export type DayRole = 'start' | 'end' | 'single' | 'inside' | 'invalid' | null;

export function dayRole(range: RangePick, iso: string): DayRole {
  if (range.invalidEnd === iso) return 'invalid';
  // Partenza senza ritorno (ancora da scegliere) o viaggio di un giorno: cerchio senza fascia.
  if (range.start === iso && (!range.end || range.end === iso)) return 'single';
  if (range.start === iso) return 'start';
  if (range.end === iso) return 'end';
  if (range.start && range.end && iso > range.start && iso < range.end) return 'inside';
  return null;
}

/** Errori delle date (stesse regole del backend, più il divieto dei giorni passati per un viaggio nuovo). */
export type DateRangeError = 'end-before-start' | 'past' | null;

export function dateRangeError(start: string | null, end: string | null, today: string): DateRangeError {
  if (start && start < today) return 'past';
  if (start && end && end < start) return 'end-before-start';
  return null;
}

/** Le date permettono di andare avanti: partenza e ritorno scelti e senza errori. */
export function isRangeComplete(range: RangePick, today: string): boolean {
  return !!range.start && !!range.end && !range.invalidEnd && dateRangeError(range.start, range.end, today) === null;
}

/** «4 giorni, 3 notti»; un solo giorno: «1 giorno». */
export function stayLength(start: string, end: string): string {
  const nights = Math.max(daysBetween(start, end), 0);
  const days = nights + 1;
  if (nights === 0) return '1 giorno';
  return `${days} giorni, ${nights} ${nights === 1 ? 'notte' : 'notti'}`;
}

/**
 * Intervallo esteso come nel design: «Sab 6 – mar 9 febbraio», tra mesi diversi «Mer 30 dicembre – sab 2 gennaio»,
 * tra anni diversi con gli anni. Un giorno solo: «Sab 6 febbraio».
 */
export function formatLongRange(start: string, end: string | null): string {
  const s = parts(start);
  const sDay = `${capitalize(WEEKDAY_SHORT[weekday(start)])} ${s.d}`;
  if (!end || end === start) return `${sDay} ${MONTH_LONG[s.m]}`;
  const e = parts(end);
  const eDay = `${WEEKDAY_SHORT[weekday(end)]} ${e.d}`;
  if (s.y !== e.y) return `${sDay} ${MONTH_LONG[s.m]} ${s.y} – ${eDay} ${MONTH_LONG[e.m]} ${e.y}`;
  if (s.m !== e.m) return `${sDay} ${MONTH_LONG[s.m]} – ${eDay} ${MONTH_LONG[e.m]}`;
  return `${sDay} – ${eDay} ${MONTH_LONG[e.m]}`;
}

/** Intervallo breve per la testata dei passi: «6 – 9 feb», «30 dic – 2 gen», «6 feb». */
export function formatShortRange(start: string, end: string | null): string {
  const s = parts(start);
  if (!end || end === start) return `${s.d} ${MONTH_SHORT[s.m]}`;
  const e = parts(end);
  if (s.y === e.y && s.m === e.m) return `${s.d} – ${e.d} ${MONTH_SHORT[e.m]}`;
  return `${s.d} ${MONTH_SHORT[s.m]} – ${e.d} ${MONTH_SHORT[e.m]}`;
}

/** Nome accessibile di un giorno del calendario: «sabato 6 febbraio 2027». */
export function dayLabel(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${WEEKDAY_LONG[weekday(iso)]} ${d} ${MONTH_LONG[m]} ${y}`;
}

/** Giorno e mese: «14 dicembre». */
export function dayMonth(iso: string): string {
  const { m, d } = parts(iso);
  return `${d} ${MONTH_LONG[m]}`;
}

/** Il giorno dopo, solo il numero: per «dopo il 14». */
export function dayNumber(iso: string): number {
  return parts(iso).d;
}

/** Elenco italiano: «Porto», «Porto e Lisbona», «Porto, Lisbona e Faro». */
export function joinNames(names: readonly string[]): string {
  const list = names.map(n => n.trim()).filter(Boolean);
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}`;
}

/**
 * Chi viene, in una frase: «Solo tu», «Tu e Le Sardine», «Tu, Le Sardine e Sara», «Tu e Sara».
 * `group` è il nome del gruppo scelto (null se nessuno), `people` i nomi delle persone invitate.
 */
export function whoSummary(group: string | null, people: readonly string[]): string {
  const others = [group ?? '', ...people].map(n => n.trim()).filter(Boolean);
  return others.length ? joinNames(['Tu', ...others]) : 'Solo tu';
}

/** Conto alla rovescia della schermata «Si parte per…»: «58 giorni alla partenza», «1 giorno…», «Oggi si parte». */
export function departureCountdown(today: string, start: string): { value: string; label: string } {
  const days = daysBetween(today, start);
  if (days <= 0) return { value: 'Oggi', label: 'si parte' };
  return { value: String(days), label: days === 1 ? 'giorno alla partenza' : 'giorni alla partenza' };
}

/** Giorno del biglietto: «sab 6» e «febbraio». */
export function ticketDay(iso: string): { day: string; month: string } {
  const { m, d } = parts(iso);
  return { day: `${WEEKDAY_SHORT[weekday(iso)]} ${d}`, month: MONTH_LONG[m] };
}

/** «4 invitati · 1 in attesa», «1 invitato», «Solo tu». `others` sono tutti gli altri (membri e inviti), `pending` gli inviti. */
export function invitedSummary(others: number, pending: number): string {
  if (others <= 0) return 'Solo tu';
  const base = `${others} ${others === 1 ? 'invitato' : 'invitati'}`;
  return pending > 0 ? `${base} · ${pending} in attesa` : base;
}

/**
 * Frase sotto «Si parte per…!»: dove lo trovano gli altri e a chi è partito l'invito.
 * `group` è il gruppo scelto tra i propri (null se ne è stato creato uno per il viaggio).
 */
export function doneMessage(group: string | null, invited: readonly string[]): string {
  const names = joinNames(invited);
  if (group && names) return `Il viaggio è pronto: lo trovano già in ${group} e abbiamo mandato l'invito a ${names}.`;
  if (group) return `Il viaggio è pronto: lo trovano già in ${group}.`;
  if (names) return `Il viaggio è pronto. Abbiamo mandato l'invito a ${names}.`;
  return 'Il viaggio è pronto. Quando vuoi, invita qualcuno con il link.';
}

/** Il flusso contiene qualcosa che varrebbe la pena salvare come bozza. */
export function hasDraftContent(d: Pick<TripDraft, 'mete' | 'start' | 'groupId' | 'people' | 'title'>): boolean {
  return d.mete.length > 0 || !!d.start || !!d.groupId || d.people.length > 0 || !!d.title?.trim();
}

/** Aggiorna la bozza con lo stesso id o la aggiunge; la più recente in cima. */
export function upsertDraft(list: readonly TripDraft[], draft: TripDraft): TripDraft[] {
  return [draft, ...list.filter(d => d.id !== draft.id)];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isStrOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string';
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Bozze lette dal dispositivo: tiene solo quelle con la forma giusta (dati vecchi o rovinati non rompono la pagina).
 */
export function parseDrafts(raw: unknown): TripDraft[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((d): d is TripDraft =>
    isObj(d)
    && typeof d['id'] === 'string' && typeof d['savedAt'] === 'string'
    && [1, 2, 3, 4].includes(d['step'] as number)
    && Array.isArray(d['mete']) && (d['mete'] as unknown[]).every(m => isObj(m) && typeof m['name'] === 'string')
    && (d['start'] === null || (typeof d['start'] === 'string' && ISO_DAY.test(d['start'])))
    && (d['end'] === null || (typeof d['end'] === 'string' && ISO_DAY.test(d['end'])))
    && isStrOrNull(d['groupId']) && isStrOrNull(d['title'])
    && Array.isArray(d['people']) && (d['people'] as unknown[]).every(p => isObj(p) && typeof p['id'] === 'string' && typeof p['name'] === 'string'));
}

/** Riga della bozza in «I tuoi viaggi»: «Porto e Lisbona» e «Bozza · passo 2 di 4 · 6 – 9 feb». */
export function draftSummary(d: TripDraft): { title: string; meta: string } {
  const names = joinNames(d.mete.map(m => m.name));
  const title = d.title?.trim() || names || 'Viaggio senza meta';
  const parts = [`Bozza · passo ${d.step} di 4`];
  if (d.start) parts.push(formatShortRange(d.start, d.end));
  return { title, meta: parts.join(' · ') };
}

/** Mette `item` in cima alle scelte recenti (senza doppioni per `id`), tenendone al massimo `max`. */
export function pushRecent<T extends { id: string }>(list: readonly T[], item: T, max = 5): T[] {
  return [item, ...list.filter(x => x.id !== item.id)].slice(0, Math.max(max, 0));
}

/** Aggiunge una meta all'elenco se non c'è già (stesso nome, senza badare a maiuscole e spazi). */
export function addUniqueName<T extends { name: string }>(list: readonly T[], item: T): T[] {
  const key = item.name.trim().toLocaleLowerCase('it-IT');
  if (!key || list.some(x => x.name.trim().toLocaleLowerCase('it-IT') === key)) return [...list];
  return [...list, item];
}


/**
 * Funzioni pure dei componenti base Mercato (#190): avatar, gruppi di avatar, progressi.
 */

/** Tono di un avatar Mercato: «iniziali su paprika e basilico, mai arcobaleno». */
export type AvatarTone = 'filled' | 'secondary' | 'tint';

const AVATAR_TONES: readonly AvatarTone[] = ['filled', 'secondary', 'tint'];

/**
 * Iniziali da mostrare in un avatar: prima lettera delle prime due parole (Elena Faraci → EF),
 * una sola lettera se il nome è di una parola, `fallback` se il nome è vuoto.
 * Rispetta i caratteri fuori dal piano base (emoji, lettere composte).
 */
export function initials(name: string | null | undefined, fallback = '?'): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return fallback;
  const first = (w: string) => Array.from(w)[0] ?? '';
  const letters = words.length === 1 ? first(words[0]) : first(words[0]) + first(words[1]);
  return letters.toLocaleUpperCase('it-IT');
}

/** Tono dell'avatar in posizione `index` di un gruppo: alterna pieno, basilico e tinta. */
export function avatarTone(index: number): AvatarTone {
  const i = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;
  return AVATAR_TONES[i % AVATAR_TONES.length];
}

/**
 * Divide un elenco tra gli avatar visibili e il numero di quelli nascosti (il «+N»).
 * Se gli elementi superano `max`, se ne mostrano `max - 1` e il resto va nel «+N»,
 * così il gruppo non supera mai `max` cerchi.
 */
export function splitAvatars<T>(list: readonly T[], max: number): { visible: T[]; hidden: number } {
  const limit = Math.max(1, Math.trunc(Number.isFinite(max) ? max : 1));
  if (list.length <= limit) return { visible: [...list], hidden: 0 };
  const shown = limit - 1;
  return { visible: list.slice(0, shown), hidden: list.length - shown };
}

/**
 * Segmenti del progresso a passi: `true` per i passi fatti o in corso (1..current), `false` per gli altri.
 * `current` e `total` fuori intervallo vengono riportati nei limiti.
 */
export function stepSegments(current: number, total: number): boolean[] {
  const count = Math.max(0, Math.trunc(Number.isFinite(total) ? total : 0));
  const done = Math.min(count, Math.max(0, Math.trunc(Number.isFinite(current) ? current : 0)));
  return Array.from({ length: count }, (_, i) => i < done);
}

/** Percentuale tra 0 e 100 (valori non numerici → 0). */
export function clampPercent(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/**
 * Divide `text` nella parte che corrisponde all'inizio di `query` (da mettere in grassetto nei suggerimenti,
 * es. «**Port**o») e nel resto. Senza corrispondenza all'inizio `match` è vuoto. Non bada a maiuscole e accenti.
 */
export function splitMatch(text: string, query: string): { match: string; rest: string } {
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('it-IT');
  const q = fold(query.trim());
  if (!q || q.length > text.length || fold(text.slice(0, q.length)) !== q) return { match: '', rest: text };
  return { match: text.slice(0, q.length), rest: text.slice(q.length) };
}

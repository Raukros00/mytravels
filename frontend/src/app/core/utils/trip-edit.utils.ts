/**
 * Modifica del viaggio (#179): controlli sulle nuove date. Solo funzioni pure.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Giorni del viaggio, estremi compresi (10 → 12 giugno = 3); null se le date mancano, non sono valide o sono invertite. */
export function tripDayCount(startIso: string | null | undefined, endIso: string | null | undefined): number | null {
  const start = utcDay(startIso);
  const end = utcDay(endIso);
  if (start === null || end === null || end < start) return null;
  return Math.round((end - start) / 86_400_000) + 1;
}

export interface DayStop {
  name: string;
  assignedDay?: number | null;
}

/**
 * Tappe pianificate in giorni che non esisterebbero più con `dayCount` giorni (viaggio accorciato):
 * resterebbero invisibili nell'itinerario. Ordinate per giorno, poi per nome.
 */
export function stopsBeyondLastDay(stops: readonly DayStop[], dayCount: number): DayStop[] {
  return stops
    .filter(s => typeof s.assignedDay === 'number' && s.assignedDay > dayCount)
    .sort((a, b) => (a.assignedDay! - b.assignedDay!) || a.name.localeCompare(b.name, 'it'));
}

function utcDay(iso: string | null | undefined): number | null {
  const m = ISO_DATE.exec(iso ?? '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  // 2027-02-30 non esiste: Date lo sposterebbe a marzo.
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.getTime();
}

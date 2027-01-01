import { TripPoll } from '../../../core/models/trip-poll.model';
import { MEAL_DEFAULT_TIMES, isValidTime, toMinutes } from '../../../core/utils/day-schedule.utils';
import { todayIso } from '../../../core/utils/date.utils';

/**
 * Voti del viaggio (#235) nelle sezioni Oggi e Itinerario (#230, #231): le tappe «da decidere» della giornata,
 * i voti che aspettano l'utente, la scadenza da mostrare e il voto ottimistico. Solo funzioni pure.
 */

/** Voto aperto in cui l'utente non ha ancora votato («voti che aspettano te»). */
export function isWaitingForMe(poll: TripPoll): boolean {
  return poll.status === 'open' && !poll.myOptionId;
}

/**
 * Le tappe «da decidere» di un giorno: i voti del pasto di quel giorno ancora aperti, o chiusi senza vincitore
 * (pareggio: sceglie chi l'ha creato). Un voto deciso è già diventato la tappa col posto scelto.
 */
export function pendingMealPolls(polls: readonly TripPoll[], day: number): TripPoll[] {
  return polls
    .filter(p => p.kind === 'meal' && p.day === day && p.status !== 'decided')
    .sort((a, b) => (pollMinutes(a) ?? 24 * 60) - (pollMinutes(b) ?? 24 * 60));
}

/** Orario della tappa del voto: quello indicato, altrimenti l'orario indicativo del pasto (pranzo 12:30, cena 20:00). */
export function pollTime(poll: Pick<TripPoll, 'startTime' | 'meal'>): string | null {
  if (isValidTime(poll.startTime)) return poll.startTime;
  return (poll.meal && MEAL_DEFAULT_TIMES[poll.meal]?.start) || null;
}

export function pollMinutes(poll: Pick<TripPoll, 'startTime' | 'meal'>): number | null {
  const time = pollTime(poll);
  return time ? toMinutes(time) : null;
}

/** Ora locale `HH:mm` di un istante ISO-8601; null se non è una data valida. */
export function localTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Scadenza di un voto aperto rispetto a oggi (`yyyy-MM-dd`, dall'orologio dell'app): `today` («votate entro le 18:00»),
 * `later` («entro il 15/11 alle 18:00»), o null senza scadenza.
 */
export function deadlineInfo(deadline: string | null | undefined, today: string): { when: 'today' | 'later'; time: string; date: string } | null {
  const time = localTime(deadline);
  if (!deadline || !time) return null;
  const date = todayIso(new Date(deadline));
  return { when: date === today ? 'today' : 'later', time, date };
}

/** Le tappe pianificate tra cui inserire il voto: indice della prima con un orario successivo a quello del voto. */
export function insertionIndex(stopMinutes: readonly (number | null)[], poll: Pick<TripPoll, 'startTime' | 'meal'>): number {
  const at = pollMinutes(poll);
  if (at == null) return stopMinutes.length;
  const index = stopMinutes.findIndex(m => m != null && m > at);
  return index === -1 ? stopMinutes.length : index;
}

/**
 * Il voto come lo vedrà il server dopo «Vota» (`optionId`) o «Ritira» (null), per l'aggiornamento ottimistico:
 * conteggi, «mine», chi ha votato e chi manca. Chi era in testa lo ricalcola il server alla risposta.
 */
export function applyMyVote(poll: TripPoll, optionId: string | null, myId: string | null | undefined): TripPoll {
  const previous = poll.myOptionId;
  if (previous === optionId) return poll;
  const options = poll.options.map(o => {
    let votes = o.votes;
    let voters = o.voters;
    if (o.id === previous) {
      votes = Math.max(0, votes - 1);
      voters = myId ? voters.filter(v => v !== myId) : voters;
    }
    if (o.id === optionId) {
      votes += 1;
      voters = myId && !voters.includes(myId) ? [...voters, myId] : voters;
    }
    return { ...o, votes, voters, mine: o.id === optionId };
  });
  const votedDelta = !previous && optionId ? 1 : previous && !optionId ? -1 : 0;
  const pendingVoters = !myId ? poll.pendingVoters
    : optionId ? poll.pendingVoters.filter(v => v !== myId)
      : poll.pendingVoters.includes(myId) ? poll.pendingVoters : [...poll.pendingVoters, myId];
  return {
    ...poll,
    options,
    myOptionId: optionId,
    votedCount: Math.max(0, poll.votedCount + votedDelta),
    pendingVoters
  };
}

/** Nome da mostrare di un'opzione: il posto proposto (pasto) o il testo (sondaggio). */
export function optionName(option: { label: string | null; placeName: string | null }): string {
  return option.placeName || option.label || '';
}

/** Sostituisce (o aggiunge in fondo) un voto nell'elenco, mantenendo l'ordine. */
export function upsertPoll(polls: readonly TripPoll[], poll: TripPoll): TripPoll[] {
  return polls.some(p => p.id === poll.id) ? polls.map(p => p.id === poll.id ? poll : p) : [...polls, poll];
}

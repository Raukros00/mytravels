import { TripPoll } from './models/trip-poll.model';

/**
 * Voto (o ritiro con `optionId` null) applicato subito in locale, in attesa della risposta del server: sposta il
 * voto dell'utente, aggiorna voti, votanti e chi manca. Il server resta la fonte di verità (la sua risposta sostituisce).
 */
export function applyLocalVote(poll: TripPoll, optionId: string | null, myId: string): TripPoll {
  const before = poll.myOptionId;
  if (before === optionId) return poll;
  const options = poll.options.map(o => {
    let { votes, voters } = o;
    if (o.id === before) {
      votes = Math.max(0, votes - 1);
      voters = voters.filter(v => v !== myId);
    }
    if (o.id === optionId) {
      votes += 1;
      voters = voters.includes(myId) ? voters : [...voters, myId];
    }
    return { ...o, votes, voters, mine: o.id === optionId };
  });
  const voted = optionId != null;
  const wasVoted = before != null;
  const votedCount = poll.votedCount + (voted && !wasVoted ? 1 : !voted && wasVoted ? -1 : 0);
  const pendingVoters = voted
    ? poll.pendingVoters.filter(v => v !== myId)
    : (poll.pendingVoters.includes(myId) ? poll.pendingVoters : [...poll.pendingVoters, myId]);
  return { ...poll, options, myOptionId: optionId, votedCount: Math.max(0, votedCount), pendingVoters };
}

/** Sostituisce (o aggiunge) un voto nell'elenco, mantenendo l'ordine. */
export function upsertPoll(polls: readonly TripPoll[], poll: TripPoll): TripPoll[] {
  return polls.some(p => p.id === poll.id) ? polls.map(p => p.id === poll.id ? poll : p) : [...polls, poll];
}

/**
 * «Decisioni aperte» (#234): i voti aperti che aspettano il voto dell'utente prima (i più vicini alla chiusura in
 * cima), poi quelli già votati; infine i pareggi chiusi che deve decidere lui.
 */
export function openDecisions(polls: readonly TripPoll[]): TripPoll[] {
  const open = polls.filter(p => p.status === 'open');
  const byDeadline = (a: TripPoll, b: TripPoll) => a.deadline.localeCompare(b.deadline) || a.id.localeCompare(b.id);
  const waiting = open.filter(p => p.myOptionId == null).sort(byDeadline);
  const voted = open.filter(p => p.myOptionId != null).sort(byDeadline);
  const toChoose = polls.filter(p => p.status === 'closed' && p.canManage).sort(byDeadline);
  return [...waiting, ...voted, ...toChoose];
}

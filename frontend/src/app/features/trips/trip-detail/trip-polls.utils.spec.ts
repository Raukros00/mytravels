import { TripPoll } from './models/trip-poll.model';
import { applyLocalVote, openDecisions, upsertPoll } from './trip-polls.utils';

function option(id: string, votes = 0, voters: string[] = []) {
  return { id, position: 0, label: id, placeId: null, placeName: null, proposedBy: null, votes, voters, mine: false, leading: false, winner: false };
}

function poll(id: string, extra: Partial<TripPoll> = {}): TripPoll {
  return {
    id, tripId: 't', kind: 'meal', title: 'Cena', day: 1, date: null, meal: 'dinner', startTime: null, status: 'open',
    deadline: '2026-11-14T17:00:00Z', createdBy: 'u1', createdAt: '', closedAt: null, closedReason: null, canManage: false,
    options: [option('a', 1, ['u2']), option('b')], tied: false, winnerOptionId: null, eligibleVoters: 3, votedCount: 1,
    pendingVoters: ['me', 'u3'], myOptionId: null, lastReminderAt: null, serverTime: '', ...extra
  };
}

describe('trip-polls.utils', () => {
  it('vota, cambia voto e ritira in locale', () => {
    const voted = applyLocalVote(poll('p'), 'b', 'me');
    expect(voted.myOptionId).toBe('b');
    expect(voted.options.map(o => [o.votes, o.mine])).toEqual([[1, false], [1, true]]);
    expect(voted.votedCount).toBe(2);
    expect(voted.pendingVoters).toEqual(['u3']);

    const changed = applyLocalVote(voted, 'a', 'me');
    expect(changed.options.map(o => o.votes)).toEqual([2, 0]);
    expect(changed.options[0].voters).toEqual(['u2', 'me']);
    expect(changed.votedCount).toBe(2);

    const withdrawn = applyLocalVote(changed, null, 'me');
    expect(withdrawn.myOptionId).toBeNull();
    expect(withdrawn.options.map(o => o.votes)).toEqual([1, 0]);
    expect(withdrawn.votedCount).toBe(1);
    expect(withdrawn.pendingVoters).toEqual(['u3', 'me']);
  });

  it('stesso voto: nessun cambiamento', () => {
    const p = poll('p', { myOptionId: 'a' });
    expect(applyLocalVote(p, 'a', 'me')).toBe(p);
  });

  it('upsertPoll sostituisce o aggiunge', () => {
    const list = [poll('a'), poll('b')];
    expect(upsertPoll(list, poll('b', { title: 'X' })).map(p => p.title)).toEqual(['Cena', 'X']);
    expect(upsertPoll(list, poll('c')).map(p => p.id)).toEqual(['a', 'b', 'c']);
  });

  it('decisioni aperte: prima quelle che aspettano me, poi le votate, poi i pareggi da scegliere', () => {
    const list = [
      poll('votata', { myOptionId: 'a' }),
      poll('tardi', { deadline: '2026-11-15T17:00:00Z' }),
      poll('presto'),
      poll('decisa', { status: 'decided' }),
      poll('pari', { status: 'closed', canManage: true }),
      poll('pari-altri', { status: 'closed' })
    ];
    expect(openDecisions(list).map(p => p.id)).toEqual(['presto', 'tardi', 'votata', 'pari']);
  });
});

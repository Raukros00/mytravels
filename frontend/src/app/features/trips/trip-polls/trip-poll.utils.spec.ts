import { TripPoll, TripPollOption } from '../../../core/models/trip-poll.model';
import {
  applyMyVote,
  deadlineInfo,
  insertionIndex,
  isWaitingForMe,
  localTime,
  optionName,
  pendingMealPolls,
  pollTime,
  upsertPoll
} from './trip-poll.utils';

const option = (id: string, extra: Partial<TripPollOption> = {}): TripPollOption => ({
  id, position: 0, label: null, placeId: `place-${id}`, placeName: id, proposedBy: 'u1',
  votes: 0, voters: [], mine: false, leading: false, winner: false, ...extra
});

const poll = (id: string, extra: Partial<TripPoll> = {}): TripPoll => ({
  id, tripId: 't1', kind: 'meal', title: null, day: 2, date: '2030-07-03', meal: 'dinner', startTime: null,
  status: 'open', deadline: null, createdBy: 'u1', canManage: false, options: [], tied: false, winnerOptionId: null,
  eligibleVoters: 4, votedCount: 0, pendingVoters: ['me', 'u2', 'u3', 'u4'], myOptionId: null, ...extra
});

describe('trip-poll.utils', () => {
  it('isWaitingForMe: solo i voti aperti senza il mio voto', () => {
    expect(isWaitingForMe(poll('a'))).toBeTrue();
    expect(isWaitingForMe(poll('b', { myOptionId: 'x' }))).toBeFalse();
    expect(isWaitingForMe(poll('c', { status: 'closed' }))).toBeFalse();
  });

  it('pendingMealPolls: voti del pasto del giorno, aperti o in pareggio, in ordine di orario', () => {
    const list = [
      poll('cena', { meal: 'dinner' }),
      poll('pranzo', { meal: 'lunch' }),
      poll('deciso', { status: 'decided' }),
      poll('altro-giorno', { day: 3 }),
      poll('sondaggio', { kind: 'poll', title: 'Sintra o Cascais?' }),
      poll('pareggio', { status: 'closed', startTime: '19:00' })
    ];
    expect(pendingMealPolls(list, 2).map(p => p.id)).toEqual(['pranzo', 'pareggio', 'cena']);
  });

  it('pollTime: l\'orario della tappa o quello indicativo del pasto', () => {
    expect(pollTime({ startTime: '21:15', meal: 'dinner' })).toBe('21:15');
    expect(pollTime({ startTime: null, meal: 'dinner' })).toBe('20:00');
    expect(pollTime({ startTime: null, meal: 'lunch' })).toBe('12:30');
    expect(pollTime({ startTime: 'sera', meal: 'aperitivo' })).toBeNull();
  });

  it('localTime e deadlineInfo: ora locale e oggi o un altro giorno', () => {
    const at18 = new Date(2030, 6, 3, 18, 0).toISOString();
    expect(localTime(at18)).toBe('18:00');
    expect(localTime('non una data')).toBeNull();
    expect(deadlineInfo(at18, '2030-07-03')).toEqual({ when: 'today', time: '18:00', date: '2030-07-03' });
    expect(deadlineInfo(at18, '2030-07-02')).toEqual({ when: 'later', time: '18:00', date: '2030-07-03' });
    expect(deadlineInfo(null, '2030-07-03')).toBeNull();
  });

  it('insertionIndex: prima della prima tappa che inizia dopo il voto, in fondo senza orario', () => {
    const minutes = [9 * 60, null, 13 * 60, 21 * 60];
    expect(insertionIndex(minutes, { startTime: '20:00', meal: null })).toBe(3);
    expect(insertionIndex(minutes, { startTime: '08:00', meal: null })).toBe(0);
    expect(insertionIndex(minutes, { startTime: '22:00', meal: null })).toBe(4);
    expect(insertionIndex(minutes, { startTime: null, meal: null })).toBe(4);
  });

  describe('applyMyVote', () => {
    const base = poll('p', { options: [option('a', { votes: 1, voters: ['u2'] }), option('b')] });

    it('primo voto: conteggi, «mine», votanti e chi manca', () => {
      const next = applyMyVote(base, 'b', 'me');
      expect(next.myOptionId).toBe('b');
      expect(next.votedCount).toBe(1);
      expect(next.options.map(o => [o.id, o.votes, o.mine])).toEqual([['a', 1, false], ['b', 1, true]]);
      expect(next.options[1].voters).toEqual(['me']);
      expect(next.pendingVoters).not.toContain('me');
    });

    it('cambio di voto: sposta il voto senza contare un votante in più', () => {
      const next = applyMyVote(applyMyVote(base, 'b', 'me'), 'a', 'me');
      expect(next.votedCount).toBe(1);
      expect(next.options.map(o => [o.id, o.votes, o.mine])).toEqual([['a', 2, true], ['b', 0, false]]);
      expect(next.options[0].voters).toEqual(['u2', 'me']);
    });

    it('ritiro: toglie il voto e torna tra chi manca', () => {
      const next = applyMyVote(applyMyVote(base, 'b', 'me'), null, 'me');
      expect(next.myOptionId).toBeNull();
      expect(next.votedCount).toBe(0);
      expect(next.options[1].votes).toBe(0);
      expect(next.pendingVoters).toContain('me');
    });

    it('stesso voto: nessun cambiamento', () => {
      const voted = applyMyVote(base, 'a', 'me');
      expect(applyMyVote(voted, 'a', 'me')).toBe(voted);
    });
  });

  it('optionName: il posto proposto o il testo del sondaggio', () => {
    expect(optionName({ placeName: 'Taberna', label: null })).toBe('Taberna');
    expect(optionName({ placeName: null, label: 'Sintra' })).toBe('Sintra');
  });

  it('upsertPoll sostituisce o aggiunge in fondo', () => {
    const list = [poll('a'), poll('b')];
    expect(upsertPoll(list, poll('b', { title: 'X' })).map(p => p.title)).toEqual([null, 'X']);
    expect(upsertPoll(list, poll('c')).map(p => p.id)).toEqual(['a', 'b', 'c']);
  });
});

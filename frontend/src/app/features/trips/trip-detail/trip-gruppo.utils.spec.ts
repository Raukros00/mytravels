import { TripPoll } from '../../../core/models/trip-poll.model';
import { CrewMember } from './models/trip-team.model';
import { crewRoleTexts, groupMetaTexts, openDecisions } from './trip-gruppo.utils';

const crew = (extra: Partial<CrewMember> = {}): CrewMember => ({
  memberId: 'u', name: 'U', roles: [], placesAdded: 0, optionsProposed: 0, paid: 0, ...extra
});

function poll(id: string, extra: Partial<TripPoll> = {}): TripPoll {
  return {
    id, tripId: 't', kind: 'meal', title: null, day: 1, date: null, meal: 'dinner', startTime: null, status: 'open',
    deadline: '2026-11-14T17:00:00Z', createdBy: 'u1', canManage: false, options: [], tied: false, winnerOptionId: null,
    eligibleVoters: 3, votedCount: 0, pendingVoters: [], myOptionId: null, ...extra
  };
}

describe('trip-gruppo.utils', () => {
  it('ruoli nel viaggio, poi i posti proposti; senza nulla il ruolo nel gruppo', () => {
    expect(crewRoleTexts(crew({ roles: ['organizer', 'treasurer'], placesAdded: 6 }), 'member').map(t => t.key)).toEqual([
      'trip.crew.roles.organizer', 'trip.crew.roles.treasurer', 'trip.crew.roles.places_other'
    ]);
    expect(crewRoleTexts(crew({ placesAdded: 1 }), 'admin')).toEqual([{ key: 'trip.crew.roles.places_one', params: { count: 1 } }]);
    expect(crewRoleTexts(crew(), 'admin')).toEqual([{ key: 'trip.group.admin' }]);
    expect(crewRoleTexts(null, 'member')).toEqual([{ key: 'trip.group.member' }]);
  });

  it('riga del gruppo solo con i dati che ci sono', () => {
    expect(groupMetaTexts('2023-04-01T10:00:00Z', { trips: 6, triedPlaces: 61 }).map(t => t.key)).toEqual([
      'trip.crew.since', 'trip.crew.trips_other', 'trip.crew.tried_other'
    ]);
    expect(groupMetaTexts('2023-04-01', { trips: 1, triedPlaces: 0 })).toEqual([
      { key: 'trip.crew.since', params: { year: 2023 } }, { key: 'trip.crew.trips_one', params: { count: 1 } }
    ]);
    expect(groupMetaTexts(null, null)).toEqual([]);
    expect(groupMetaTexts('boh', { trips: 0, triedPlaces: 1 }).map(t => t.key)).toEqual(['trip.crew.tried_one']);
  });

  it('decisioni aperte: prima quelle che aspettano me, poi le votate, poi i pareggi da scegliere', () => {
    const list = [
      poll('votata', { myOptionId: 'a' }),
      poll('tardi', { deadline: '2026-11-15T17:00:00Z' }),
      poll('senza', { deadline: null }),
      poll('presto'),
      poll('decisa', { status: 'decided' }),
      poll('pari', { status: 'closed', canManage: true }),
      poll('pari-altri', { status: 'closed' })
    ];
    expect(openDecisions(list).map(p => p.id)).toEqual(['presto', 'tardi', 'senza', 'votata', 'pari']);
  });
});

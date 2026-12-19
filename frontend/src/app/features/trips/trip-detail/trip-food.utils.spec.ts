import { TripActivity, TripPlaceToEat } from '../../../core/models/trip.model';
import { TripPoll } from './models/trip-poll.model';
import {
  clockTime,
  filterFoodPlaces,
  foodCounts,
  foodPlaceState,
  initials,
  isSameLocalDay,
  localDeadlineIso,
  matchesFoodQuery,
  mealPollTitleKey,
  nearbyActivities,
  openMealPolls,
  placesToVote,
  pollWhen,
  sortFoodPlaces,
  tiedMealPollsToDecide
} from './trip-food.utils';

function place(id: string, extra: Partial<TripPlaceToEat> = {}): TripPlaceToEat {
  return { id, tripId: 't', name: id, category: 'dinner', priceRange: '€€', address: '', bookingRequired: false, ...extra };
}

function poll(id: string, extra: Partial<TripPoll> = {}): TripPoll {
  return {
    id, tripId: 't', kind: 'meal', title: 'Cena', day: 1, date: '2026-11-14', meal: 'dinner', startTime: '20:00',
    status: 'open', deadline: '2026-11-14T17:00:00Z', createdBy: 'u1', createdAt: '2026-11-13T10:00:00Z', closedAt: null,
    closedReason: null, canManage: false, options: [], tied: false, winnerOptionId: null, eligibleVoters: 4, votedCount: 0,
    pendingVoters: [], myOptionId: null, lastReminderAt: null, serverTime: '2026-11-14T10:00:00Z', ...extra
  };
}

function option(id: string, placeId: string | null) {
  return { id, position: 0, label: null, placeId, placeName: placeId, proposedBy: 'u1', votes: 0, voters: [], mine: false, leading: false, winner: false };
}

describe('trip-food.utils', () => {
  describe('foodPlaceState', () => {
    it('usa i campi del viaggio senza risposta degli endpoint', () => {
      expect(foodPlaceState(place('a', { bookedFor: 4, addedBy: 'u2' }))).toEqual({ booked: true, bookedFor: 4, tried: false, triedManually: false, addedBy: 'u2' });
      expect(foodPlaceState(place('a', { isVisited: true })).tried).toBeTrue();
      expect(foodPlaceState(place('a')).booked).toBeFalse();
    });

    it('la risposta più recente degli endpoint prevale', () => {
      const s = foodPlaceState(place('a', { bookedFor: 4 }), {
        placeId: 'a', tripId: 't', booked: false, bookedFor: null, bookedBy: null, bookedAt: null, visited: false,
        tried: true, triedManually: true, triedAt: null, addedBy: null
      });
      expect(s).toEqual({ booked: false, bookedFor: null, tried: true, triedManually: true, addedBy: null });
    });
  });

  describe('voti del pasto', () => {
    it('aperti ordinati per scadenza, senza sondaggi e chiusi', () => {
      const list = [
        poll('b', { deadline: '2026-11-15T17:00:00Z' }),
        poll('a'),
        poll('c', { kind: 'poll' }),
        poll('d', { status: 'decided' })
      ];
      expect(openMealPolls(list).map(p => p.id)).toEqual(['a', 'b']);
    });

    it('pareggi da decidere solo per chi può', () => {
      const list = [poll('a', { status: 'closed', canManage: true }), poll('b', { status: 'closed' })];
      expect(tiedMealPollsToDecide(list).map(p => p.id)).toEqual(['a']);
    });

    it('«Da votare»: i posti proposti nei voti aperti', () => {
      const list = [
        poll('a', { options: [option('o1', 'p1'), option('o2', 'p2')] }),
        poll('b', { status: 'decided', options: [option('o3', 'p3')] })
      ];
      expect([...placesToVote(list)].sort()).toEqual(['p1', 'p2']);
    });
  });

  describe('filtri e ricerca', () => {
    const places = [
      place('Bar Mut', { specialties: 'Vermouth', bookedFor: 2 }),
      place('Cañete', { isVisited: true }),
      place('Tickets', { address: 'Avinguda del Paral·lel' })
    ];
    const stateOf = (p: TripPlaceToEat) => foodPlaceState(p);
    const toVote = new Set(['Tickets']);

    it('conteggi', () => {
      expect(foodCounts(places, stateOf, toVote)).toEqual({ all: 3, vote: 1, booked: 1, tried: 1 });
    });

    it('filtri per stato', () => {
      expect(filterFoodPlaces(places, 'booked', '', stateOf, toVote).map(p => p.id)).toEqual(['Bar Mut']);
      expect(filterFoodPlaces(places, 'tried', '', stateOf, toVote).map(p => p.id)).toEqual(['Cañete']);
      expect(filterFoodPlaces(places, 'vote', '', stateOf, toVote).map(p => p.id)).toEqual(['Tickets']);
      expect(filterFoodPlaces(places, 'all', '', stateOf, toVote).length).toBe(3);
    });

    it('ricerca su nome, specialità e indirizzo, senza accenti', () => {
      expect(matchesFoodQuery(places[0], 'vermouth')).toBeTrue();
      expect(matchesFoodQuery(places[1], 'canete')).toBeTrue();
      expect(matchesFoodQuery(places[2], 'paral')).toBeTrue();
      expect(filterFoodPlaces(places, 'all', '  MUT ', stateOf, toVote).map(p => p.id)).toEqual(['Bar Mut']);
      expect(filterFoodPlaces(places, 'tried', 'mut', stateOf, toVote)).toEqual([]);
    });
  });

  describe('sortFoodPlaces', () => {
    const near = place('Vicino', { category: 'dinner', coordinates: { lat: 41.39, lng: 2.17 } });
    const far = place('Lontano', { category: 'breakfast', coordinates: { lat: 41.5, lng: 2.3 } });
    const none = place('Aaa senza posizione', { category: 'lunch' });

    it('senza posizione: per pasto e poi per nome', () => {
      const b = place('Bodega', { category: 'dinner' });
      expect(sortFoodPlaces([near, b, none, far], null).map(r => r.place.id)).toEqual(['Lontano', 'Aaa senza posizione', 'Bodega', 'Vicino']);
      expect(sortFoodPlaces([near], null)[0].meters).toBeNull();
    });

    it('con la posizione: per distanza, i posti senza coordinate in fondo', () => {
      const rows = sortFoodPlaces([none, far, near], { lat: 41.3901, lng: 2.1701 });
      expect(rows.map(r => r.place.id)).toEqual(['Vicino', 'Lontano', 'Aaa senza posizione']);
      expect(rows[0].meters).toBeLessThan(50);
      expect(rows[2].meters).toBeNull();
    });
  });

  describe('titolo e scadenza del voto', () => {
    it('oggi, domani o un altro giorno', () => {
      expect(pollWhen('2026-11-14', '2026-11-14')).toBe('today');
      expect(pollWhen('2026-11-15', '2026-11-14')).toBe('tomorrow');
      expect(pollWhen('2026-11-20', '2026-11-14')).toBe('day');
      expect(pollWhen(null, '2026-11-14')).toBe('day');
    });

    it('chiave del titolo', () => {
      expect(mealPollTitleKey({ meal: 'dinner', date: '2026-11-14' }, '2026-11-14')).toBe('trip.food.poll.title.dinner_today');
      expect(mealPollTitleKey({ meal: 'lunch', date: '2026-11-15' }, '2026-11-14')).toBe('trip.food.poll.title.lunch_tomorrow');
      expect(mealPollTitleKey({ meal: null, date: null }, '2026-11-14')).toBe('trip.food.poll.title.dinner_day');
    });

    it('ora locale e stesso giorno (Europe/Rome)', () => {
      expect(clockTime('2026-11-14T17:00:00Z')).toBe('18:00');
      expect(clockTime('2026-07-14T16:30:00Z')).toBe('18:30');
      expect(clockTime(null)).toBe('');
      expect(clockTime('boh')).toBe('');
      expect(isSameLocalDay('2026-11-14T23:30:00Z', new Date(2026, 10, 14, 9))).toBeFalse();
      expect(isSameLocalDay('2026-11-14T17:00:00Z', new Date(2026, 10, 14, 9))).toBeTrue();
    });

    it('scadenza con il fuso locale', () => {
      expect(localDeadlineIso('2026-11-14', '18:00')).toBe('2026-11-14T18:00:00+01:00');
      expect(localDeadlineIso('2026-07-14', '18:00')).toBe('2026-07-14T18:00:00+02:00');
      expect(localDeadlineIso('2026-07-14', '25:00')).toBeNull();
      expect(localDeadlineIso('', '18:00')).toBeNull();
    });
  });

  it('iniziali', () => {
    expect(initials('Marco Rossi')).toBe('MR');
    expect(initials('elena')).toBe('E');
    expect(initials('  Anna Maria Bianchi ')).toBe('AB');
    expect(initials('')).toBe('?');
  });

  it('attività vicine al posto', () => {
    const p = place('p', { coordinates: { lat: 41.39, lng: 2.17 } });
    const acts = [
      { id: 'a', name: 'Vicina', coordinates: { lat: 41.391, lng: 2.171 } },
      { id: 'b', name: 'Lontana', coordinates: { lat: 41.5, lng: 2.3 } },
      { id: 'c', name: 'Senza posizione' }
    ] as TripActivity[];
    expect(nearbyActivities(p, acts).map(n => n.activity.id)).toEqual(['a']);
    expect(nearbyActivities(place('x'), acts)).toEqual([]);
  });
});

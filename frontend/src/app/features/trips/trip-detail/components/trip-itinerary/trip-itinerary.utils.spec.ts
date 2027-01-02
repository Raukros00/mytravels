import { TripPoll } from '../../../../../core/models/trip-poll.model';
import {
  MAX_WALK_METERS,
  circleTime,
  dayChips,
  dayLegs,
  dayTitle,
  flightTimeOn,
  formatKm,
  itineraryRows,
  pendingDayPolls,
  startMinutes,
  stopMeta,
  walkingMeters
} from './trip-itinerary.utils';

const poll = (id: string, extra: Partial<TripPoll> = {}): TripPoll => ({
  id, tripId: 't', kind: 'meal', title: null, day: 2, date: null, meal: 'dinner', startTime: null, status: 'open',
  deadline: null, createdBy: null, canManage: false, options: [], tied: false, winnerOptionId: null,
  eligibleVoters: 3, votedCount: 0, pendingVoters: [], myOptionId: null, ...extra
});

describe('trip-itinerary.utils', () => {
  it('dayChips: date, giorno della settimana, tappe, oggi, passati e volo', () => {
    const flights = { returnFlight: { departureDateTime: '2030-11-16T18:40' } as never };
    const chips = dayChips('2030-11-14', [1, 2, 3], d => (d === 1 ? 5 : 0), '2030-11-15', flights, 'it-IT');
    expect(chips.map(c => [c.day, c.date, c.weekday, c.dayOfMonth, c.stops, c.isToday, c.isPast, c.flightTime])).toEqual([
      [1, '2030-11-14', 'gio', 14, 5, false, true, null],
      [2, '2030-11-15', 'ven', 15, 0, true, false, null],
      [3, '2030-11-16', 'sab', 16, 0, false, false, '18:40']
    ]);
  });

  it('flightTimeOn: ritorno in partenza, andata in arrivo, altrimenti null', () => {
    const flights = {
      outboundFlight: { arrivalDateTime: '2030-11-14T10:05' } as never,
      returnFlight: { departureDateTime: '2030-11-18T18:40' } as never
    };
    expect(flightTimeOn(flights, '2030-11-14')).toBe('10:05');
    expect(flightTimeOn(flights, '2030-11-18')).toBe('18:40');
    expect(flightTimeOn(flights, '2030-11-15')).toBeNull();
    expect(flightTimeOn(null, '2030-11-15')).toBeNull();
  });

  it('dayTitle: giorno della settimana con la maiuscola e numero', () => {
    expect(dayTitle('2030-11-16', 'it-IT')).toBe('Sabato 16');
    expect(dayTitle('2030-11-16', 'en-GB')).toBe('Saturday 16');
  });

  it('dayLegs: dalla tappa precedente non saltata (la prima dalla partenza), a piedi entro 3 km', () => {
    const a = { name: 'A', coordinates: { lat: 38.7139, lng: -9.1335 } };
    const skipped = { name: 'S', coordinates: { lat: 38.80, lng: -9.0 }, skipped: true };
    const b = { name: 'B', coordinates: { lat: 38.7193, lng: -9.1427 } };
    const far = { name: 'C', coordinates: { lat: 38.6916, lng: -9.2160 } };
    const noCoords = { name: 'D', coordinates: null };
    const legs = dayLegs([a, skipped, b, far, noCoords]);
    expect(legs[0]).toBeNull();
    expect(legs[1]?.walk).toBeFalse();
    expect(legs[2]?.walk).toBeTrue();
    expect(legs[2]?.meters).toBeLessThan(MAX_WALK_METERS);
    expect(legs[3]?.walk).toBeFalse();
    expect(legs[4]).toBeNull();
    expect(dayLegs([a], { name: 'Casa', address: null, coordinates: { lat: 38.7140, lng: -9.1340 } })[0]?.walk).toBeTrue();
  });

  it('walkingMeters e formatKm: solo gli spostamenti a piedi, sul percorso stimato', () => {
    expect(walkingMeters([null, { meters: 1000, minutes: 16, walk: true }, { meters: 9000, minutes: 1, walk: false }])).toBeCloseTo(1300);
    expect(formatKm(6400, 'it-IT')).toBe('6,4 km');
    expect(formatKm(6400, 'en-GB')).toBe('6.4 km');
  });

  it('startMinutes: dall\'etichetta dell\'orario', () => {
    expect(startMinutes('10:00–12:30')).toBe(600);
    expect(startMinutes('pomeriggio')).toBeNull();
    expect(startMinutes(undefined)).toBeNull();
  });

  it('pendingDayPolls e itineraryRows: voti del giorno non decisi, al loro orario', () => {
    const polls = pendingDayPolls([
      poll('sondaggio', { kind: 'poll', meal: null, title: 'Sintra?' }),
      poll('cena', { startTime: '20:30' }),
      poll('pranzo', { meal: 'lunch' }),
      poll('deciso', { status: 'decided' }),
      poll('altro', { day: 3 })
    ], 2);
    expect(polls.map(p => p.id)).toEqual(['pranzo', 'cena', 'sondaggio']);

    const items = [{ id: 'a', startMinutes: 9 * 60 }, { id: 'b', startMinutes: 15 * 60 }, { id: 'c', startMinutes: null }];
    const rows = itineraryRows(items, polls);
    expect(rows.map(r => r.key)).toEqual(['a', 'poll:pranzo', 'b', 'c', 'poll:cena', 'poll:sondaggio']);
    expect(rows.filter(r => r.item).map(r => r.index)).toEqual([0, 1, 2]);
  });

  it('circleTime: l\'inizio dell\'orario per il cerchio della tappa', () => {
    expect(circleTime('10:00–12:30')).toBe('10:00');
    expect(circleTime('09:30')).toBe('09:30');
    expect(circleTime('pomeriggio')).toBeNull();
    expect(circleTime(undefined)).toBeNull();
  });

  it('stopMeta: riga di dettaglio, con l\'orario solo se non è già nel cerchio', () => {
    expect(stopMeta({ timeLabel: '13:30–15:00', timeInCircle: true, kind: 'Pranzo', booked: 'prenotato per 4' }))
      .toBe('Pranzo · prenotato per 4');
    expect(stopMeta({ timeLabel: '11:00–12:00', timeInCircle: false, kind: 'Monumento', status: 'Fatta' }))
      .toBe('11:00 · Monumento · Fatta');
    expect(stopMeta({ timeLabel: 'pomeriggio', timeInCircle: false, kind: 'Visita' })).toBe('pomeriggio · Visita');
    expect(stopMeta({ timeLabel: '', timeInCircle: false, kind: 'Visita', booked: null, status: ' ' })).toBe('Visita');
  });
});

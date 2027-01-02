import { TripActivity } from '../../../core/models/trip.model';
import {
  airportCode,
  formatFlightTime,
  formatShortDate,
  groupActivities,
  matchesActivityQuery,
  transferIcon,
  transferOptionKey
} from './trip-plan.utils';

function act(id: string, name: string, extra: Partial<TripActivity> = {}): TripActivity {
  return {
    id, tripId: 't1', name, category: 'museum', address: '', ticketsRequired: false, bookingRequired: false, ...extra
  };
}

describe('trip-plan.utils', () => {
  describe('matchesActivityQuery', () => {
    const a = act('1', 'Museu Picasso', { address: 'Carrer de Montcada, 15', notes: 'Gratis la domenica' });

    it('cerca in nome, indirizzo e note, senza maiuscole né accenti', () => {
      expect(matchesActivityQuery(a, 'picasso')).toBeTrue();
      expect(matchesActivityQuery(a, 'MONTCADA')).toBeTrue();
      expect(matchesActivityQuery(a, 'domenica')).toBeTrue();
      expect(matchesActivityQuery(act('2', 'Sagrada Família'), 'familia')).toBeTrue();
      expect(matchesActivityQuery(a, 'gaudí')).toBeFalse();
    });

    it('la ricerca vuota trova tutto', () => {
      expect(matchesActivityQuery(a, '   ')).toBeTrue();
    });
  });

  describe('groupActivities', () => {
    const list = [
      act('1', 'Zoo'),
      act('2', 'Acquario'),
      act('3', 'Park Güell', { assignedDay: 2, startTime: '15:00' }),
      act('4', 'Sagrada Família', { assignedDay: 1, startTime: '10:00' }),
      act('5', 'Casa Batlló', { assignedDay: 2, startTime: '09:30' }),
      act('6', 'Barceloneta', { assignedDay: 2 })
    ];

    it('prima le cose da pianificare per nome, poi quelle nei giorni per giorno e orario', () => {
      const g = groupActivities(list);
      expect(g.toPlan.map(a => a.name)).toEqual(['Acquario', 'Zoo']);
      expect(g.planned.map(a => a.name)).toEqual(['Sagrada Família', 'Casa Batlló', 'Park Güell', 'Barceloneta']);
    });

    it('applica la ricerca a entrambi i gruppi', () => {
      const g = groupActivities(list, 'park');
      expect(g.toPlan).toEqual([]);
      expect(g.planned.map(a => a.id)).toEqual(['3']);
    });

    it('senza attività restituisce gruppi vuoti', () => {
      expect(groupActivities(undefined)).toEqual({ toPlan: [], planned: [] });
    });
  });

  describe('spostamenti', () => {
    it('icona e chiave del mezzo, «Da definire» se manca', () => {
      expect(transferIcon('train')).toBe('train');
      expect(transferIcon(undefined)).toBe('commute');
      expect(transferOptionKey('metro')).toBe('trip.plan.transfers.options.metro');
      expect(transferOptionKey(undefined)).toBe('trip.plan.transfers.options.none');
    });
  });

  describe('voli e date', () => {
    it('sigla dell\'aeroporto', () => {
      expect(airportCode('BCN – El Prat')).toBe('BCN');
      expect(airportCode('Fiumicino')).toBe('FIU');
      expect(airportCode('')).toBe('');
      expect(airportCode(undefined)).toBe('');
    });

    it('ora e giorno del volo come sono scritti, senza fuso', () => {
      expect(formatFlightTime('2026-09-15T06:45', 'it-IT')).toBe('06:45 · 15 set');
      expect(formatFlightTime('', 'it-IT')).toBe('');
      expect(formatFlightTime('non una data', 'it-IT')).toBe('');
    });

    it('data breve in ora locale', () => {
      expect(formatShortDate('2026-09-15', 'it-IT')).toBe('15 set');
      expect(formatShortDate(undefined, 'it-IT')).toBe('');
    });
  });
});

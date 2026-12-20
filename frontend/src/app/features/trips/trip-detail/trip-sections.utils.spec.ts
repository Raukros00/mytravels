import { TripDayInfo } from '../../../core/utils/live-day.utils';
import {
  TripSection,
  defaultTripSection,
  formatDateRange,
  formatLongDate,
  parseTripSection,
  sectionForTab,
  tripHeaderMeta
} from './trip-sections.utils';

const during: TripDayInfo = { state: 'during', dayNumber: 3, totalDays: 5, daysToStart: 0, isLastDay: false };

describe('trip-sections.utils', () => {
  describe('parseTripSection', () => {
    it('riconosce le sei sezioni', () => {
      const all: TripSection[] = ['oggi', 'itinerario', 'food', 'spese', 'gruppo', 'piano'];
      for (const s of all) expect(parseTripSection(s)).toBe(s);
    });

    it('ignora valori mancanti o sconosciuti', () => {
      expect(parseTripSection(null)).toBeNull();
      expect(parseTripSection(undefined)).toBeNull();
      expect(parseTripSection('live')).toBeNull();
      expect(parseTripSection('vote')).toBeNull();
      expect(parseTripSection('FOOD')).toBeNull();
    });
  });

  describe('sectionForTab', () => {
    it('porta le schede del vecchio dettaglio nella sezione nuova', () => {
      expect(sectionForTab('itinerary')).toBe('itinerario');
      expect(sectionForTab('food')).toBe('food');
      expect(sectionForTab('expenses')).toBe('spese');
      expect(sectionForTab('activities')).toBe('piano');
      expect(sectionForTab('flights')).toBe('piano');
      expect(sectionForTab('hotel')).toBe('piano');
    });

    it('null per schede sconosciute', () => {
      expect(sectionForTab(null)).toBeNull();
      expect(sectionForTab('')).toBeNull();
      expect(sectionForTab('admin')).toBeNull();
    });
  });

  describe('defaultTripSection', () => {
    it('durante il viaggio Oggi, prima e dopo Itinerario', () => {
      expect(defaultTripSection(null, 'during')).toBe('oggi');
      expect(defaultTripSection(null, 'before')).toBe('itinerario');
      expect(defaultTripSection(null, 'after')).toBe('itinerario');
    });

    it('il vecchio ?tab= vince sempre', () => {
      expect(defaultTripSection('food', 'during')).toBe('food');
      expect(defaultTripSection('activities', 'before')).toBe('piano');
      expect(defaultTripSection('sconosciuta', 'during')).toBe('oggi');
    });
  });

  describe('tripHeaderMeta', () => {
    it('durante: giorno X di N e la data di oggi', () => {
      expect(tripHeaderMeta(during, 'sabato 14 novembre', '12 – 16 nov'))
        .toEqual({ key: 'trip.header.during', params: { day: 3, total: 5, date: 'sabato 14 novembre' } });
    });

    it('prima: domani o i giorni che mancano, con le date', () => {
      const before: TripDayInfo = { state: 'before', dayNumber: -4, totalDays: 5, daysToStart: 5, isLastDay: false };
      expect(tripHeaderMeta(before, 'x', '12 – 16 nov'))
        .toEqual({ key: 'trip.header.before', params: { days: 5, range: '12 – 16 nov' } });
      expect(tripHeaderMeta({ ...before, daysToStart: 1 }, 'x', '12 – 16 nov'))
        .toEqual({ key: 'trip.header.tomorrow', params: { range: '12 – 16 nov' } });
    });

    it('dopo: solo le date', () => {
      const after: TripDayInfo = { state: 'after', dayNumber: 9, totalDays: 5, daysToStart: 0, isLastDay: false };
      expect(tripHeaderMeta(after, 'x', '12 – 16 nov')).toEqual({ key: 'trip.header.after', params: { range: '12 – 16 nov' } });
    });
  });

  describe('date', () => {
    it('formatLongDate: giorno della settimana, giorno e mese in ora locale', () => {
      expect(formatLongDate('2026-11-14', 'it-IT')).toBe('sabato 14 novembre');
      expect(formatLongDate('2026-11-14', 'en-GB')).toBe('Saturday 14 November');
      expect(formatLongDate('', 'it-IT')).toBe('');
    });

    it('formatDateRange: stesso mese, mesi diversi, un giorno solo', () => {
      expect(formatDateRange('2026-11-12', '2026-11-16', 'it-IT')).toBe('12 – 16 nov');
      expect(formatDateRange('2026-11-30', '2026-12-02', 'it-IT')).toBe('30 nov – 2 dic');
      expect(formatDateRange('2026-11-12', '2026-11-12', 'it-IT')).toBe('12 nov');
      expect(formatDateRange('', '2026-11-12', 'it-IT')).toBe('');
    });
  });
});

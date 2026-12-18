import {
  combineLoad, daysBetween, formatPastMonth, homeView, formatTripRange, nextStopToday, proposalsToVote, splitHomeSections, tripDayOf, triedPlacesCount,
} from './trip-home.utils';

const trip = (startDate: string, endDate: string, decision?: 'proposal' | 'confirmed') => ({ startDate, endDate, decision });

describe('trip-home.utils', () => {
  describe('daysBetween', () => {
    it('conta i giorni di calendario', () => {
      expect(daysBetween('2026-11-12', '2026-11-16')).toBe(4);
      expect(daysBetween('2026-11-16', '2026-11-12')).toBe(-4);
      expect(daysBetween('2026-11-12', '2026-11-12')).toBe(0);
    });

    it('non è influenzato dal cambio dell\'ora legale', () => {
      expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
      expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
    });

    it('passa da un anno all\'altro', () => {
      expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    });
  });

  describe('splitHomeSections', () => {
    const today = '2026-11-14';

    it('mette il viaggio di oggi in corso', () => {
      const a = trip('2026-11-12', '2026-11-16');
      expect(splitHomeSections([a], today).ongoing).toBe(a);
    });

    it('conta il primo e l\'ultimo giorno come in corso', () => {
      expect(splitHomeSections([trip('2026-11-14', '2026-11-16')], today).ongoing).not.toBeNull();
      expect(splitHomeSections([trip('2026-11-10', '2026-11-14')], today).ongoing).not.toBeNull();
    });

    it('con più viaggi in corso sceglie quello iniziato più di recente', () => {
      const old = trip('2026-11-01', '2026-11-20');
      const recent = trip('2026-11-13', '2026-11-15');
      expect(splitHomeSections([old, recent], today).ongoing).toBe(recent);
    });

    it('non mette le proposte tra i viaggi in corso, anche se le date coincidono', () => {
      const p = trip('2026-11-12', '2026-11-16', 'proposal');
      const s = splitHomeSections([p], today);
      expect(s.ongoing).toBeNull();
      expect(s.proposals).toEqual([p]);
      expect(s.upcoming).toEqual([]);
    });

    it('ordina i prossimi dal più vicino e i passati dal più recente', () => {
      const far = trip('2027-03-01', '2027-03-05');
      const near = trip('2026-12-30', '2027-01-02');
      const p1 = trip('2026-01-10', '2026-01-12');
      const p2 = trip('2026-03-05', '2026-03-08');
      const s = splitHomeSections([far, p1, near, p2], today);
      expect(s.upcoming).toEqual([near, far]);
      expect(s.past).toEqual([p2, p1]);
    });

    it('un viaggio non finisce in due sezioni', () => {
      const all = [trip('2026-11-12', '2026-11-16'), trip('2027-01-01', '2027-01-03'), trip('2026-01-01', '2026-01-03'), trip('2026-12-01', '2026-12-02', 'proposal')];
      const s = splitHomeSections(all, today);
      const count = (s.ongoing ? 1 : 0) + s.proposals.length + s.upcoming.length + s.past.length;
      expect(count).toBe(all.length);
    });

    it('senza viaggi tutte le sezioni sono vuote', () => {
      expect(splitHomeSections([], today)).toEqual({ ongoing: null, proposals: [], upcoming: [], past: [] });
    });
  });

  describe('tripDayOf', () => {
    it('calcola il giorno e il totale', () => {
      expect(tripDayOf('2026-11-12', '2026-11-16', '2026-11-14')).toEqual({ day: 3, total: 5 });
      expect(tripDayOf('2026-11-12', '2026-11-16', '2026-11-12')).toEqual({ day: 1, total: 5 });
      expect(tripDayOf('2026-11-12', '2026-11-16', '2026-11-16')).toEqual({ day: 5, total: 5 });
    });

    it('non esce dai limiti del viaggio', () => {
      expect(tripDayOf('2026-11-12', '2026-11-16', '2026-11-01').day).toBe(1);
      expect(tripDayOf('2026-11-12', '2026-11-16', '2026-12-01').day).toBe(5);
    });
  });

  describe('formatTripRange', () => {
    it('nello stesso mese scrive il mese per esteso una volta sola', () => {
      expect(formatTripRange('2026-11-12', '2026-11-16')).toBe('12 – 16 novembre');
    });

    it('tra mesi diversi abbrevia i mesi', () => {
      expect(formatTripRange('2026-12-30', '2027-01-02')).toBe('30 dic – 2 gen');
    });

    it('un solo giorno', () => {
      expect(formatTripRange('2026-11-12', '2026-11-12')).toBe('12 novembre');
      expect(formatTripRange('2026-11-12', '')).toBe('12 novembre');
    });

    it('senza date restituisce una stringa vuota', () => {
      expect(formatTripRange('', '')).toBe('');
    });
  });

  describe('formatPastMonth', () => {
    it('scrive solo il mese se è dell\'anno corrente', () => {
      expect(formatPastMonth('2026-03-14', '2026-11-14')).toBe('marzo');
    });

    it('aggiunge l\'anno se è di un anno diverso', () => {
      expect(formatPastMonth('2025-10-03', '2026-11-14')).toBe('ottobre 2025');
    });
  });

  describe('triedPlacesCount', () => {
    it('somma tappe fatte e ristoranti visitati', () => {
      expect(triedPlacesCount({
        activities: [{ isCompleted: true }, { isCompleted: false }, { isCompleted: true }] as never,
        placesToEat: [{ isVisited: true }, { isVisited: false }] as never,
      })).toBe(3);
    });

    it('è zero se i dati non sono caricati', () => {
      expect(triedPlacesCount({})).toBe(0);
    });
  });

  describe('proposalsToVote', () => {
    it('conta le proposte che l\'utente non ha ancora votato', () => {
      const list = [{ votes: ['u1'] }, { votes: ['u2'] }, { votes: [] }, {}];
      expect(proposalsToVote(list, 'u1')).toBe(3);
    });

    it('senza utente non conta niente', () => {
      expect(proposalsToVote([{ votes: [] }], null)).toBe(0);
    });
  });

  describe('nextStopToday', () => {
    const trip = {
      activities: [
        { name: 'Museo', assignedDay: 3, startTime: '10:00', isCompleted: true },
        { name: 'Castello', assignedDay: 3, startTime: '16:00' },
        { name: 'Altro giorno', assignedDay: 2, startTime: '14:00' },
        { name: 'Saltata', assignedDay: 3, startTime: '13:45', isSkipped: true },
        { name: 'Senza orario', assignedDay: 3 },
      ],
      placesToEat: [
        { name: 'Taberna do Largo', assignedDay: 3, startTime: '13:30' },
        { name: 'Già mangiato', assignedDay: 3, startTime: '12:00', isVisited: true },
      ],
    } as never;

    it('sceglie la prima tappa del giorno da adesso in poi', () => {
      expect(nextStopToday(trip, 3, '12:10')).toEqual({ time: '13:30', name: 'Taberna do Largo' });
    });

    it('salta quelle già fatte, saltate, senza orario o di altri giorni', () => {
      expect(nextStopToday(trip, 3, '08:00')).toEqual({ time: '13:30', name: 'Taberna do Largo' });
      expect(nextStopToday(trip, 3, '14:00')).toEqual({ time: '16:00', name: 'Castello' });
    });

    it('una tappa all\'ora esatta è ancora la prossima', () => {
      expect(nextStopToday(trip, 3, '13:30')?.name).toBe('Taberna do Largo');
    });

    it('è null se non resta niente o i dati non ci sono', () => {
      expect(nextStopToday(trip, 3, '18:00')).toBeNull();
      expect(nextStopToday({}, 3, '08:00')).toBeNull();
    });
  });

  describe('combineLoad', () => {
    it('in corso se almeno uno è in corso o non è ancora partito', () => {
      expect(combineLoad(['loaded', 'loading', 'error'])).toBe('loading');
      expect(combineLoad(['loaded', 'idle'])).toBe('loading');
    });

    it('errore se, finiti tutti, almeno uno è fallito', () => {
      expect(combineLoad(['loaded', 'error'])).toBe('error');
    });

    it('caricato se tutti sono arrivati, o se non c\'è niente da caricare', () => {
      expect(combineLoad(['loaded', 'loaded'])).toBe('loaded');
      expect(combineLoad([])).toBe('loaded');
    });
  });

  describe('homeView', () => {
    it('con viaggi salvati mostra sempre le sezioni, anche durante il caricamento o dopo un errore', () => {
      expect(homeView(true, 'loading', [])).toBe('content');
      expect(homeView(true, 'error', ['error'])).toBe('content');
    });

    it('senza viaggi: scheletri finché gruppi o viaggi non sono arrivati', () => {
      expect(homeView(false, 'idle', [])).toBe('loading');
      expect(homeView(false, 'loading', [])).toBe('loading');
      expect(homeView(false, 'loaded', ['loaded', 'loading'])).toBe('loading');
      expect(homeView(false, 'error', ['loading'])).toBe('loading');
    });

    it('senza viaggi: errore se gruppi o viaggi non si sono caricati', () => {
      expect(homeView(false, 'error', [])).toBe('error');
      expect(homeView(false, 'loaded', ['loaded', 'error'])).toBe('error');
    });

    it('primo accesso: tutto caricato e nessun viaggio (anche senza gruppi)', () => {
      expect(homeView(false, 'loaded', [])).toBe('empty');
      expect(homeView(false, 'loaded', ['loaded', 'loaded'])).toBe('empty');
    });
  });
});

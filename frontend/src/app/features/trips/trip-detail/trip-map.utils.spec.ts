import { DayMapLabels, DayMapStop, dayMapLabels, dayMapPoints, dayMapSummary, pinStateFromItem, pinStateFromLive } from './trip-map.utils';

const labels: DayMapLabels = {
  start: 'Partenza della giornata',
  hotel: 'Alloggio',
  me: 'Sei qui',
  states: { done: 'fatta', next: 'prossima', todo: 'da fare', pending: 'da decidere', skipped: 'saltata' }
};

const stop = (id: string, extra: Partial<DayMapStop> = {}): DayMapStop => ({
  id, type: 'activity', name: id, coordinates: { lat: 45, lng: 7 }, state: 'todo', ...extra
});

describe('trip-map.utils', () => {
  describe('dayMapPoints', () => {
    it('numera le tappe come nell\'elenco, anche se alcune non hanno una posizione', () => {
      const points = dayMapPoints({
        stops: [stop('Duomo', { state: 'done' }), stop('Senza posto', { coordinates: null }), stop('Trattoria', { type: 'food', state: 'next' })],
        labels
      });
      expect(points.map(p => [p.name, p.order, p.state, p.stateLabel, p.category])).toEqual([
        ['Duomo', 1, 'done', 'fatta', 'activity'],
        ['Trattoria', 3, 'next', 'prossima', 'food']
      ]);
      expect(points.every(p => p.inRoute !== false)).toBeTrue();
    });

    it('la partenza apre il percorso; l\'alloggio lontano resta fuori dal percorso', () => {
      const points = dayMapPoints({
        stops: [stop('Duomo')],
        start: { name: 'Casa', address: 'Via Roma 1', coordinates: { lat: 45.1, lng: 7.1 } },
        hotel: { name: 'Hotel', address: 'Via Po 2', coordinates: { lat: 45.2, lng: 7.2 } },
        labels
      });
      expect(points.map(p => p.id)).toEqual(['day_start', 'hotel_stop', 'Duomo']);
      expect(points[0]).toEqual(jasmine.objectContaining({ category: 'start', timeSlot: 'Partenza della giornata' }));
      expect(points[0].inRoute).toBeUndefined();
      expect(points[1]).toEqual(jasmine.objectContaining({ category: 'hotel', inRoute: false }));
    });

    it('senza partenza il percorso parte dall\'alloggio', () => {
      const points = dayMapPoints({
        stops: [stop('Duomo')], hotel: { name: 'Hotel', coordinates: { lat: 45.2, lng: 7.2 } }, labels
      });
      expect(points[0]).toEqual(jasmine.objectContaining({ id: 'hotel_stop', inRoute: true }));
    });

    it('l\'alloggio non si ripete se è il punto di partenza (meno di 150 m)', () => {
      const points = dayMapPoints({
        stops: [],
        start: { name: 'Casa', coordinates: { lat: 45, lng: 7 } },
        hotel: { name: 'Hotel', coordinates: { lat: 45.0005, lng: 7 } },
        labels
      });
      expect(points.map(p => p.id)).toEqual(['day_start']);
    });

    it('partenza e alloggio senza coordinate non compaiono; il nome manca → indirizzo o etichetta', () => {
      expect(dayMapPoints({ stops: [], start: { name: 'Casa', coordinates: null }, hotel: { name: 'Hotel' }, labels })).toEqual([]);
      const [p] = dayMapPoints({ stops: [], start: { name: '', address: 'Via Roma 1', coordinates: { lat: 1, lng: 2 } }, labels });
      expect(p.name).toBe('Via Roma 1');
    });

    it('la posizione del telefono è in fondo e fuori dal percorso', () => {
      const points = dayMapPoints({ stops: [stop('Duomo')], me: { lat: 45.3, lng: 7.3 }, labels });
      expect(points[1]).toEqual(jasmine.objectContaining({ id: 'me', category: 'me', name: 'Sei qui', inRoute: false }));
    });
  });

  it('dayMapSummary conta solo le tappe numerate e quelle fatte', () => {
    const points = dayMapPoints({
      stops: [stop('A', { state: 'done' }), stop('B', { state: 'done' }), stop('C'), stop('D', { coordinates: null, state: 'done' })],
      start: { name: 'Casa', coordinates: { lat: 1, lng: 1 } },
      me: { lat: 2, lng: 2 },
      labels
    });
    expect(dayMapSummary(points)).toEqual({ places: 3, done: 2 });
    expect(dayMapSummary([])).toEqual({ places: 0, done: 0 });
  });

  it('pinStateFromLive: in corso e prossima sono «prossima», non segnata è da fare', () => {
    expect(pinStateFromLive('done')).toBe('done');
    expect(pinStateFromLive('skipped')).toBe('skipped');
    expect(pinStateFromLive('current')).toBe('next');
    expect(pinStateFromLive('next')).toBe('next');
    expect(pinStateFromLive('todo')).toBe('todo');
    expect(pinStateFromLive('missed')).toBe('todo');
  });

  it('dayMapLabels prende i testi dalle chiavi trip.map.*', () => {
    const l = dayMapLabels(key => `[${key}]`);
    expect(l.start).toBe('[trip.map.start]');
    expect(l.me).toBe('[trip.map.me]');
    expect(l.states.pending).toBe('[trip.map.states.pending]');
  });

  it('pinStateFromItem: fatta, saltata o da fare', () => {
    expect(pinStateFromItem({ isCompleted: true })).toBe('done');
    expect(pinStateFromItem({ isSkipped: true })).toBe('skipped');
    expect(pinStateFromItem({})).toBe('todo');
  });
});

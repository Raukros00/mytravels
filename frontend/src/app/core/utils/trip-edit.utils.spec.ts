import { stopsBeyondLastDay, tripDayCount } from './trip-edit.utils';

describe('trip-edit.utils', () => {
  it('tripDayCount: giorni con gli estremi compresi, anche a cavallo dell\'ora legale', () => {
    expect(tripDayCount('2027-06-10', '2027-06-12')).toBe(3);
    expect(tripDayCount('2027-06-10', '2027-06-10')).toBe(1);
    expect(tripDayCount('2027-03-27', '2027-03-29')).toBe(3);
    expect(tripDayCount('2027-10-30', '2027-11-01')).toBe(3);
    expect(tripDayCount('2027-12-30', '2028-01-02')).toBe(4);
  });

  it('tripDayCount: null con date mancanti, non valide o invertite', () => {
    expect(tripDayCount('2027-06-12', '2027-06-10')).toBeNull();
    expect(tripDayCount('', '2027-06-10')).toBeNull();
    expect(tripDayCount(null, undefined)).toBeNull();
    expect(tripDayCount('2027-02-30', '2027-03-02')).toBeNull();
    expect(tripDayCount('10/06/2027', '2027-06-12')).toBeNull();
  });

  it('stopsBeyondLastDay: solo le tappe nei giorni che spariscono, in ordine', () => {
    const stops = [
      { name: 'Saline', assignedDay: 4 },
      { name: 'Cantine Fina', assignedDay: 2 },
      { name: 'Mozia', assignedDay: 3 },
      { name: 'Baglio', assignedDay: 3 },
      { name: 'Nel backlog', assignedDay: null },
      { name: 'Senza giorno' },
    ];
    expect(stopsBeyondLastDay(stops, 2).map(s => s.name)).toEqual(['Baglio', 'Mozia', 'Saline']);
    expect(stopsBeyondLastDay(stops, 4)).toEqual([]);
  });
});

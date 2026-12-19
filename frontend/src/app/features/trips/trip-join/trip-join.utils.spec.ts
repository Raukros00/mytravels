import {
  findOverlappingTrip, joinList, parseTripCodeError, permissionKeys, retryMinutes, shortDay, shortRange,
} from './trip-join.utils';

const headers = (map: Record<string, string>) => ({ get: (name: string) => map[name] ?? null });

describe('trip-join.utils', () => {
  describe('parseTripCodeError', () => {
    it('riconosce i codici d\'errore del backend con i tentativi rimasti', () => {
      expect(parseTripCodeError({ status: 404, error: { code: 'TRIP_CODE_INVALID', message: 'x', attemptsLeft: 3 } }))
        .toEqual({ kind: 'invalid', attemptsLeft: 3, retryAfterSeconds: null });
      expect(parseTripCodeError({ status: 410, error: { code: 'TRIP_CODE_EXPIRED', attemptsLeft: 0 } }))
        .toEqual({ kind: 'expired', attemptsLeft: 0, retryAfterSeconds: null });
      expect(parseTripCodeError({ status: 400, error: { code: 'TRIP_CODE_MALFORMED' } }).kind).toBe('malformed');
    });

    it('legge l\'attesa del blocco dal corpo o, in mancanza, dall\'header Retry-After', () => {
      expect(parseTripCodeError({ status: 429, error: { code: 'TRIP_CODE_LOCKED', retryAfterSeconds: 540 } }))
        .toEqual({ kind: 'locked', attemptsLeft: null, retryAfterSeconds: 540 });
      expect(parseTripCodeError({ status: 429, error: null, headers: headers({ 'Retry-After': '120' }) }))
        .toEqual({ kind: 'locked', attemptsLeft: null, retryAfterSeconds: 120 });
    });

    it('senza codice usa lo status; rete assente e altri errori hanno il loro tipo', () => {
      expect(parseTripCodeError({ status: 404, error: 'Not found' }).kind).toBe('invalid');
      expect(parseTripCodeError({ status: 410 }).kind).toBe('expired');
      expect(parseTripCodeError({ status: 0 }).kind).toBe('offline');
      expect(parseTripCodeError({ status: 504 }).kind).toBe('offline');
      expect(parseTripCodeError({ status: 500, error: { message: 'boom' } }).kind).toBe('generic');
      expect(parseTripCodeError(null).kind).toBe('offline');
    });

    it('ignora valori non numerici o negativi', () => {
      const parsed = parseTripCodeError({ status: 404, error: { code: 'TRIP_CODE_INVALID', attemptsLeft: 'tre', retryAfterSeconds: -5 } });
      expect(parsed.attemptsLeft).toBeNull();
      expect(parsed.retryAfterSeconds).toBeNull();
    });
  });

  describe('retryMinutes', () => {
    it('arrotonda per eccesso e mostra almeno un minuto', () => {
      expect(retryMinutes(600)).toBe(10);
      expect(retryMinutes(541)).toBe(10);
      expect(retryMinutes(59)).toBe(1);
      expect(retryMinutes(0)).toBe(1);
      expect(retryMinutes(null)).toBe(1);
    });
  });

  describe('findOverlappingTrip', () => {
    const trips = [
      { id: 'a', title: 'Lecce', startDate: '2026-12-30', endDate: '2027-01-01', confirmed: true },
      { id: 'b', title: 'Porto', startDate: '2027-01-10', endDate: '2027-01-12', confirmed: true },
      { id: 'c', title: 'Proposta', startDate: '2026-12-29', endDate: '2027-01-02', confirmed: false },
      { id: 'd', title: 'Prima', startDate: '2026-12-20', endDate: '2026-12-31', confirmed: true },
    ];

    it('trova il primo viaggio confermato che si sovrappone, per data di partenza', () => {
      expect(findOverlappingTrip(trips, '2026-12-30', '2027-01-02')?.id).toBe('d');
      expect(findOverlappingTrip(trips, '2027-01-01', '2027-01-05')?.id).toBe('a');
      expect(findOverlappingTrip(trips, '2027-01-11', '2027-01-11')?.id).toBe('b');
    });

    it('conta gli estremi: si torna il giorno in cui l\'altro parte', () => {
      expect(findOverlappingTrip(trips, '2027-01-05', '2027-01-10')?.id).toBe('b');
      expect(findOverlappingTrip(trips, '2027-01-12', '2027-01-20')?.id).toBe('b');
    });

    it('nessun avviso senza sovrapposizioni, per il viaggio stesso o per le sole proposte', () => {
      expect(findOverlappingTrip(trips, '2027-01-03', '2027-01-09')).toBeNull();
      expect(findOverlappingTrip(trips, '2027-01-10', '2027-01-12', 'b')).toBeNull();
      expect(findOverlappingTrip([trips[2]], '2026-12-30', '2027-01-01')).toBeNull();
    });

    it('date mancanti o rovesciate: nessun avviso', () => {
      expect(findOverlappingTrip(trips, null, '2027-01-02')).toBeNull();
      expect(findOverlappingTrip(trips, '2027-01-02', '2026-12-30')).toBeNull();
      expect(findOverlappingTrip([{ id: 'x', title: 'x', startDate: '', endDate: '' }], '2027-01-01', '2027-01-02')).toBeNull();
    });
  });

  describe('shortDay e shortRange', () => {
    it('formatta in italiano', () => {
      expect(shortDay('2026-12-30')).toBe('30 dic');
      expect(shortRange('2026-12-30', '2027-01-02')).toBe('30 dic – 2 gen');
      expect(shortRange('2027-02-06', '2027-02-09')).toBe('6 – 9 feb');
      expect(shortRange('2027-02-26', '2027-03-02')).toBe('26 feb – 2 mar');
      expect(shortRange('2027-02-06', '2027-02-06')).toBe('6 feb');
      expect(shortRange('2027-02-06', null)).toBe('6 feb');
    });

    it('formatta in inglese', () => {
      expect(shortDay('2026-12-30', 'en')).toBe('Dec 30');
      expect(shortRange('2027-02-06', '2027-02-09', 'en')).toBe('Feb 6 – 9');
      expect(shortRange('2027-02-26', '2027-03-02', 'en')).toBe('Feb 26 – Mar 2');
    });
  });

  describe('permissionKeys', () => {
    it('ordina i permessi e omette «vedere» se si può modificare', () => {
      expect(permissionKeys(['view_itinerary', 'edit_itinerary', 'manage_expenses', 'vote', 'view_group_trips']))
        .toEqual(['vote', 'manage_expenses', 'edit_itinerary', 'view_group_trips']);
      expect(permissionKeys(['view_itinerary'])).toEqual(['view_itinerary']);
    });

    it('ignora chiavi sconosciute e valori vuoti', () => {
      expect(permissionKeys(['fly', 'vote'])).toEqual(['vote']);
      expect(permissionKeys(null)).toEqual([]);
    });
  });

  describe('joinList', () => {
    it('unisce con virgole e congiunzione', () => {
      expect(joinList([], 'e')).toBe('');
      expect(joinList(['votare'], 'e')).toBe('votare');
      expect(joinList(['votare', 'aggiungere spese'], 'e')).toBe('votare e aggiungere spese');
      expect(joinList(['vote', 'add expenses', 'edit the plan'], 'and')).toBe('vote, add expenses and edit the plan');
    });
  });
});

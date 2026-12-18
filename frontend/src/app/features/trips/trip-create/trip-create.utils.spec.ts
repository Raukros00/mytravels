import {
  EMPTY_RANGE, addUniqueName, dateRangeError, draftSummary, hasDraftContent, parseDrafts, upsertDraft, departureCountdown, doneMessage, invitedSummary, ticketDay, dayLabel, dayMonth, dayNumber, dayRole, formatLongRange, formatShortRange,
  isMonthBefore, isRangeComplete, joinNames, monthGrid, monthOf, monthTitle, pickDay, pushRecent, shiftMonth, stayLength, whoSummary,
} from './trip-create.utils';
import { TripDraft } from './trip-wizard.model';

const draft = (over: Partial<TripDraft> = {}): TripDraft => ({
  id: 'd1', savedAt: '2026-12-18T10:00:00.000Z', step: 2, mete: [{ name: 'Porto', place: null }],
  start: null, end: null, groupId: null, people: [], title: null, ...over,
});

describe('trip-create.utils', () => {
  describe('mesi del calendario', () => {
    it('ricava il mese da una data e lo sposta anche tra un anno e l\'altro', () => {
      expect(monthOf('2026-12-18')).toEqual({ year: 2026, month: 11 });
      expect(shiftMonth({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 });
      expect(shiftMonth({ year: 2027, month: 0 }, -1)).toEqual({ year: 2026, month: 11 });
      expect(shiftMonth({ year: 2027, month: 1 }, 14)).toEqual({ year: 2028, month: 3 });
    });

    it('confronta i mesi', () => {
      expect(isMonthBefore({ year: 2026, month: 11 }, { year: 2027, month: 0 })).toBeTrue();
      expect(isMonthBefore({ year: 2027, month: 0 }, { year: 2027, month: 0 })).toBeFalse();
    });

    it('titolo del mese con la maiuscola', () => {
      expect(monthTitle({ year: 2027, month: 1 })).toBe('Febbraio 2027');
    });
  });

  describe('monthGrid', () => {
    it('parte da lunedì: febbraio 2027 inizia di lunedì, senza posti vuoti', () => {
      const grid = monthGrid({ year: 2027, month: 1 }, '2026-12-18');
      expect(grid.length).toBe(28);
      expect(grid[0]).toEqual({ iso: '2027-02-01', day: 1, past: false });
    });

    it('dicembre 2026 inizia di martedì: un posto vuoto, e i giorni prima di oggi sono passati', () => {
      const grid = monthGrid({ year: 2026, month: 11 }, '2026-12-10');
      expect(grid[0]).toBeNull();
      expect(grid[1]).toEqual({ iso: '2026-12-01', day: 1, past: true });
      expect(grid.filter(c => c?.past).length).toBe(9);
      expect(grid.find(c => c?.day === 10)?.past).toBeFalse();
      expect(grid.length).toBe(32);
    });

    it('conta il 29 febbraio negli anni bisestili e una domenica come ultimo giorno della settimana', () => {
      expect(monthGrid({ year: 2028, month: 1 }, '2026-01-01').filter(Boolean).length).toBe(29);
      // Agosto 2027 inizia di domenica: sei posti vuoti.
      expect(monthGrid({ year: 2027, month: 7 }, '2026-01-01').slice(0, 7).filter(c => c === null).length).toBe(6);
    });
  });

  describe('pickDay e dayRole', () => {
    it('primo tocco partenza, secondo ritorno, terzo ricomincia', () => {
      let r = pickDay(EMPTY_RANGE, '2027-02-06');
      expect(r).toEqual({ start: '2027-02-06', end: null, invalidEnd: null });
      expect(dayRole(r, '2027-02-06')).toBe('single');
      r = pickDay(r, '2027-02-09');
      expect(r).toEqual({ start: '2027-02-06', end: '2027-02-09', invalidEnd: null });
      expect(dayRole(r, '2027-02-06')).toBe('start');
      expect(dayRole(r, '2027-02-07')).toBe('inside');
      expect(dayRole(r, '2027-02-09')).toBe('end');
      expect(dayRole(r, '2027-02-10')).toBeNull();
      r = pickDay(r, '2027-02-20');
      expect(r).toEqual({ start: '2027-02-20', end: null, invalidEnd: null });
    });

    it('lo stesso giorno due volte è un viaggio di un giorno', () => {
      const r = pickDay(pickDay(EMPTY_RANGE, '2027-02-06'), '2027-02-06');
      expect(r.end).toBe('2027-02-06');
      expect(dayRole(r, '2027-02-06')).toBe('single');
    });

    it('un ritorno prima della partenza resta segnato come errore finché non si corregge', () => {
      let r = pickDay(EMPTY_RANGE, '2026-12-14');
      r = pickDay(r, '2026-12-11');
      expect(r).toEqual({ start: '2026-12-14', end: null, invalidEnd: '2026-12-11' });
      expect(dayRole(r, '2026-12-11')).toBe('invalid');
      expect(isRangeComplete(r, '2026-12-10')).toBeFalse();
      r = pickDay(r, '2026-12-16');
      expect(r).toEqual({ start: '2026-12-14', end: '2026-12-16', invalidEnd: null });
      expect(isRangeComplete(r, '2026-12-10')).toBeTrue();
    });
  });

  describe('dateRangeError', () => {
    it('come il backend: la fine non precede l\'inizio; in più niente partenze nel passato', () => {
      expect(dateRangeError('2027-05-10', '2027-05-08', '2026-12-18')).toBe('end-before-start');
      expect(dateRangeError('2026-12-17', '2026-12-20', '2026-12-18')).toBe('past');
      expect(dateRangeError('2026-12-18', '2026-12-18', '2026-12-18')).toBeNull();
      expect(dateRangeError(null, null, '2026-12-18')).toBeNull();
    });

    it('servono partenza e ritorno', () => {
      expect(isRangeComplete({ start: '2027-01-01', end: null, invalidEnd: null }, '2026-12-18')).toBeFalse();
      expect(isRangeComplete(EMPTY_RANGE, '2026-12-18')).toBeFalse();
    });
  });

  describe('testi delle date', () => {
    it('durata in giorni e notti', () => {
      expect(stayLength('2027-02-06', '2027-02-09')).toBe('4 giorni, 3 notti');
      expect(stayLength('2027-02-06', '2027-02-07')).toBe('2 giorni, 1 notte');
      expect(stayLength('2027-02-06', '2027-02-06')).toBe('1 giorno');
      // Ora legale: il conto resta per giorni di calendario.
      expect(stayLength('2027-03-27', '2027-03-29')).toBe('3 giorni, 2 notti');
    });

    it('intervallo esteso con i giorni della settimana', () => {
      expect(formatLongRange('2027-02-06', '2027-02-09')).toBe('Sab 6 – mar 9 febbraio');
      expect(formatLongRange('2026-12-30', '2027-01-02')).toBe('Mer 30 dicembre 2026 – sab 2 gennaio 2027');
      expect(formatLongRange('2027-04-30', '2027-05-02')).toBe('Ven 30 aprile – dom 2 maggio');
      expect(formatLongRange('2027-02-06', null)).toBe('Sab 6 febbraio');
      expect(formatLongRange('2027-02-06', '2027-02-06')).toBe('Sab 6 febbraio');
    });

    it('intervallo breve per la testata', () => {
      expect(formatShortRange('2027-02-06', '2027-02-09')).toBe('6 – 9 feb');
      expect(formatShortRange('2026-12-30', '2027-01-02')).toBe('30 dic – 2 gen');
      expect(formatShortRange('2027-02-06', null)).toBe('6 feb');
    });

    it('nome del giorno per i lettori di schermo e giorno con mese', () => {
      expect(dayLabel('2027-02-06')).toBe('sabato 6 febbraio 2027');
      expect(dayMonth('2026-12-14')).toBe('14 dicembre');
      expect(dayNumber('2026-12-04')).toBe(4);
    });
  });

  describe('mete', () => {
    it('elenco in italiano', () => {
      expect(joinNames([])).toBe('');
      expect(joinNames(['Porto'])).toBe('Porto');
      expect(joinNames(['Porto', 'Lisbona'])).toBe('Porto e Lisbona');
      expect(joinNames(['Porto', ' Lisbona ', 'Faro'])).toBe('Porto, Lisbona e Faro');
    });

    it('conto alla rovescia calcolato da oggi', () => {
      expect(departureCountdown('2026-12-10', '2027-02-06')).toEqual({ value: '58', label: 'giorni alla partenza' });
      expect(departureCountdown('2026-12-10', '2026-12-11')).toEqual({ value: '1', label: 'giorno alla partenza' });
      expect(departureCountdown('2026-12-10', '2026-12-10')).toEqual({ value: 'Oggi', label: 'si parte' });
    });

    it('giorni del biglietto', () => {
      expect(ticketDay('2027-02-06')).toEqual({ day: 'sab 6', month: 'febbraio' });
      expect(ticketDay('2027-02-09')).toEqual({ day: 'mar 9', month: 'febbraio' });
    });

    it('invitati e inviti in attesa', () => {
      expect(invitedSummary(0, 0)).toBe('Solo tu');
      expect(invitedSummary(1, 0)).toBe('1 invitato');
      expect(invitedSummary(4, 1)).toBe('4 invitati · 1 in attesa');
      expect(invitedSummary(2, 2)).toBe('2 invitati · 2 in attesa');
    });

    it('frase della schermata finale', () => {
      expect(doneMessage('Le Sardine', [])).toBe('Il viaggio è pronto: lo trovano già in Le Sardine.');
      expect(doneMessage('Le Sardine', ['Sara'])).toBe('Il viaggio è pronto: lo trovano già in Le Sardine e abbiamo mandato l\'invito a Sara.');
      expect(doneMessage(null, ['Sara', 'Luca'])).toBe('Il viaggio è pronto. Abbiamo mandato l\'invito a Sara e Luca.');
      expect(doneMessage(null, [])).toBe('Il viaggio è pronto. Quando vuoi, invita qualcuno con il link.');
    });

    it('chi viene, in una frase', () => {
      expect(whoSummary(null, [])).toBe('Solo tu');
      expect(whoSummary('Le Sardine', [])).toBe('Tu e Le Sardine');
      expect(whoSummary('Le Sardine', ['Sara'])).toBe('Tu, Le Sardine e Sara');
      expect(whoSummary(null, ['Sara', 'Luca'])).toBe('Tu, Sara e Luca');
      expect(whoSummary('  ', [])).toBe('Solo tu');
    });

    it('le scelte recenti: la più nuova in cima, senza doppioni, al massimo 5', () => {
      const ids = (list: { id: string }[]) => list.map(x => x.id);
      expect(ids(pushRecent([{ id: 'a' }, { id: 'b' }], { id: 'b' }))).toEqual(['b', 'a']);
      expect(ids(pushRecent([], { id: 'a' }))).toEqual(['a']);
      const full = ['1', '2', '3', '4', '5'].map(id => ({ id }));
      expect(ids(pushRecent(full, { id: '6' }))).toEqual(['6', '1', '2', '3', '4']);
    });

    it('non aggiunge due volte la stessa meta', () => {
      const list = [{ name: 'Porto' }];
      expect(addUniqueName(list, { name: ' porto ' })).toEqual([{ name: 'Porto' }]);
      expect(addUniqueName(list, { name: 'Lisbona' })).toEqual([{ name: 'Porto' }, { name: 'Lisbona' }]);
      expect(addUniqueName(list, { name: '  ' })).toEqual([{ name: 'Porto' }]);
    });
  });
  describe('bozze', () => {
    it('c\'è qualcosa da salvare solo se il flusso è stato toccato', () => {
      const empty = { mete: [], start: null, groupId: null, people: [], title: null };
      expect(hasDraftContent(empty)).toBeFalse();
      expect(hasDraftContent({ ...empty, title: '  ' })).toBeFalse();
      expect(hasDraftContent({ ...empty, mete: [{ name: 'Porto', place: null }] })).toBeTrue();
      expect(hasDraftContent({ ...empty, start: '2027-02-06' })).toBeTrue();
      expect(hasDraftContent({ ...empty, groupId: 'g1' })).toBeTrue();
      expect(hasDraftContent({ ...empty, people: [{ id: 'u1', name: 'Sara' }] })).toBeTrue();
      expect(hasDraftContent({ ...empty, title: 'Weekend' })).toBeTrue();
    });

    it('salvare di nuovo una bozza la aggiorna e la porta in cima', () => {
      const list = [draft({ id: 'a' }), draft({ id: 'b' })];
      expect(upsertDraft(list, draft({ id: 'b', step: 3 })).map(d => [d.id, d.step])).toEqual([['b', 3], ['a', 2]]);
      expect(upsertDraft(list, draft({ id: 'c' })).map(d => d.id)).toEqual(['c', 'a', 'b']);
    });

    it('scarta le bozze rovinate o di un formato diverso', () => {
      expect(parseDrafts(null)).toEqual([]);
      expect(parseDrafts('x')).toEqual([]);
      expect(parseDrafts([draft()])).toEqual([draft()]);
      expect(parseDrafts([draft(), { id: 'x' }, draft({ step: 7 as never }), draft({ start: '6 febbraio' })]).length).toBe(1);
      expect(parseDrafts([draft({ people: [{ id: 1 } as never] })])).toEqual([]);
    });

    it('riga della bozza nella home', () => {
      expect(draftSummary(draft())).toEqual({ title: 'Porto', meta: 'Bozza · passo 2 di 4' });
      expect(draftSummary(draft({ start: '2027-02-06', end: '2027-02-09', step: 3 })))
        .toEqual({ title: 'Porto', meta: 'Bozza · passo 3 di 4 · 6 – 9 feb' });
      expect(draftSummary(draft({ title: 'Porto con calma' })).title).toBe('Porto con calma');
      expect(draftSummary(draft({ mete: [], groupId: 'g1' })).title).toBe('Viaggio senza meta');
    });
  });
});

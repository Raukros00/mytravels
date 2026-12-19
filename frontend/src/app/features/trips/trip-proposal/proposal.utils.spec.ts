import {
  addUniqueRange, canRemindNow, chooserText, creatorText, deadlineBounds, deadlineError, deadlineErrorText, decidedSummary,
  defaultDeadline, formatDeadlineLong, formatDeadlineShort, formatTime, joinOr, membersWithYou, missingVoteKinds, optionLabel,
  pendingText, suggestedTitle, tieMessage, toLocalInputValue, toOffsetIso, voteOptionIds, votePercent, votedText,
  votersSentence,
} from './proposal.utils';

// I test girano con TZ=Europe/Rome (vedi `npm run test:unit`).
describe('proposal.utils', () => {
  describe('scadenza', () => {
    it('propone dopodomani alle 21:00, anche a cavallo di mese e anno', () => {
      expect(toLocalInputValue(defaultDeadline(new Date(2026, 11, 18, 10, 30)))).toBe('2026-12-20T21:00');
      expect(toLocalInputValue(defaultDeadline(new Date(2026, 11, 31, 23, 50)))).toBe('2027-01-02T21:00');
    });

    it('scrive l\'istante con il fuso locale (ora solare e legale)', () => {
      expect(toOffsetIso(new Date(2026, 11, 20, 21, 0))).toBe('2026-12-20T21:00:00+01:00');
      expect(toOffsetIso(new Date(2027, 6, 3, 9, 5, 7))).toBe('2027-07-03T09:05:07+02:00');
    });

    it('ore e minuti con due cifre', () => {
      expect(formatTime(new Date(2026, 0, 1, 7, 5))).toBe('07:05');
    });

    it('limiti del selettore: da qualche minuto da adesso a 90 giorni', () => {
      const now = new Date(2026, 11, 18, 10, 0);
      const { min, max } = deadlineBounds(now);
      expect(min).toBe('2026-12-18T10:05');
      expect(max.startsWith('2027-03-18')).toBeTrue();
    });

    it('errori: mancante, già passata (o troppo vicina), oltre 90 giorni', () => {
      const now = new Date(2026, 11, 18, 10, 0);
      expect(deadlineError(null, now)).toBe('missing');
      expect(deadlineError(new Date(Number.NaN), now)).toBe('missing');
      expect(deadlineError(new Date(2026, 11, 18, 9, 0), now)).toBe('past');
      expect(deadlineError(new Date(2026, 11, 18, 10, 2), now)).toBe('past');
      expect(deadlineError(new Date(2026, 11, 20, 21, 0), now)).toBeNull();
      expect(deadlineError(new Date(2027, 2, 18, 9, 0), now)).toBeNull();
      expect(deadlineError(new Date(2027, 2, 19, 11, 0), now)).toBe('too-far');
      expect(deadlineErrorText(null)).toBeNull();
      expect(deadlineErrorText('too-far')).toContain('90 giorni');
    });

    it('scadenza per esteso, con l\'anno solo se diverso', () => {
      const now = new Date(2026, 11, 18, 10, 0);
      expect(formatDeadlineLong(new Date(2026, 11, 20, 21, 0), now)).toBe('Domenica 20 dicembre, 21:00');
      expect(formatDeadlineLong(new Date(2027, 0, 4, 9, 30), now)).toBe('Lunedì 4 gennaio 2027, 09:30');
    });
  });

  describe('testi', () => {
    it('elenca le mete con «o»', () => {
      expect(joinOr([])).toBe('');
      expect(joinOr(['Lecce'])).toBe('Lecce');
      expect(joinOr(['Lecce', ' Ostuni '])).toBe('Lecce o Ostuni');
      expect(joinOr(['Lecce', 'Polignano', 'Ostuni'])).toBe('Lecce, Polignano o Ostuni');
    });

    it('nome proposto dalle mete, tagliato con i puntini', () => {
      expect(suggestedTitle(['Lecce', 'Ostuni'], 40)).toBe('Lecce o Ostuni');
      const long = suggestedTitle(['Polignano a Mare', 'Santa Maria di Leuca', 'Ostuni'], 20);
      expect(long.length).toBeLessThanOrEqual(20);
      expect(long.endsWith('…')).toBeTrue();
    });

    it('chi vota', () => {
      expect(votersSentence('Le Sardine')).toBe('Aggiungi le opzioni: chi è in Le Sardine vota entro la scadenza.');
      expect(votersSentence(null)).toContain('il gruppo vota');
      expect(membersWithYou(4)).toBe('4 persone con te');
      expect(membersWithYou(1)).toBe('Solo tu, per ora');
    });
  });

  describe('votazione (#203)', () => {
    const now = new Date(2026, 11, 18, 10, 0); // venerdì

    it('scadenza breve: oggi, domani, giorno della settimana, mese e anno quando servono', () => {
      expect(formatDeadlineShort(new Date(2026, 11, 18, 21, 0), now)).toBe('oggi, 21:00');
      expect(formatDeadlineShort(new Date(2026, 11, 19, 9, 30), now)).toBe('domani, 09:30');
      expect(formatDeadlineShort(new Date(2026, 11, 20, 21, 0), now)).toBe('dom 20, 21:00');
      expect(formatDeadlineShort(new Date(2027, 0, 3, 21, 0), now)).toBe('dom 3 gen 2027, 21:00');
      expect(formatDeadlineShort(new Date(2026, 10, 30, 8, 0), new Date(2026, 10, 2))).toBe('lun 30, 08:00');
    });

    it('avanzamento del voto', () => {
      expect(votedText(3, 4)).toBe('3 su 4 hanno votato');
      expect(votedText(1, 4)).toBe('1 su 4 ha votato');
      expect(votedText(0, 4)).toBe('Nessuno ha ancora votato');
      expect(votedText(4, 4)).toBe('Hanno votato tutti');
      expect(votedText(1, 1)).toBe('Hai votato');
    });

    it('barra: voti su chi ha votato', () => {
      expect(votePercent(2, 3)).toBe(67);
      expect(votePercent(3, 4)).toBe(75);
      expect(votePercent(0, 4)).toBe(0);
      expect(votePercent(1, 0)).toBe(0);
      expect(votePercent(5, 4)).toBe(100);
    });

    it('chi manca', () => {
      expect(pendingText([])).toBe('');
      expect(pendingText(['Luca'])).toBe('Manca Luca.');
      expect(pendingText(['Luca', 'Sara'])).toBe('Mancano Luca e Sara.');
      expect(pendingText(['Luca', 'Sara', 'Marco'])).toBe('Mancano Luca, Sara e Marco.');
      expect(pendingText(['Luca', 'Sara', 'Marco', 'Giulia'])).toBe('Mancano Luca, Sara, Marco e un\'altra persona.');
      expect(pendingText(['A', 'B', 'C', 'D', 'E'])).toBe('Mancano A, B, C e altre 2 persone.');
    });

    it('nome delle opzioni', () => {
      const fmt = (s: string, e: string) => `${s}/${e}`;
      expect(optionLabel({ kind: 'destination', destination: 'Lecce', startDate: null, endDate: null }, fmt)).toBe('Lecce');
      expect(optionLabel({ kind: 'dates', destination: null, startDate: '2027-04-24', endDate: '2027-04-26' }, fmt)).toBe('2027-04-24/2027-04-26');
    });

    it('cosa manca per votare e cosa si manda', () => {
      const shape = { destinations: [{ id: 'd1' }, { id: 'd2' }], dates: [{ id: 't1' }] };
      expect(missingVoteKinds(shape, { destination: null, dates: null })).toEqual(['destination']);
      expect(missingVoteKinds(shape, { destination: 'd2', dates: null })).toEqual([]);
      // Le uniche date in gara vanno nel voto anche senza sceglierle.
      expect(voteOptionIds(shape, { destination: 'd2', dates: null })).toEqual(['d2', 't1']);
      const both = { destinations: [{ id: 'd1' }, { id: 'd2' }], dates: [{ id: 't1' }, { id: 't2' }] };
      expect(missingVoteKinds(both, { destination: null, dates: null })).toEqual(['destination', 'dates']);
      expect(voteOptionIds(both, { destination: 'd1', dates: 't2' })).toEqual(['d1', 't2']);
      // Una scelta che non esiste più non si manda.
      expect(voteOptionIds(both, { destination: 'x', dates: 't2' })).toEqual(['t2']);
      const legacy = { destinations: [{ id: 'd1' }], dates: [{ id: 't1' }] };
      expect(missingVoteKinds(legacy, { destination: null, dates: null })).toEqual([]);
      expect(voteOptionIds(legacy, { destination: null, dates: null })).toEqual(['d1', 't1']);
    });

    it('«Ricordaglielo» una volta l\'ora (ora del server)', () => {
      expect(canRemindNow(null, '2026-12-18T10:00:00Z')).toBeTrue();
      expect(canRemindNow('2026-12-18T09:30:00Z', '2026-12-18T10:00:00Z')).toBeFalse();
      expect(canRemindNow('2026-12-18T09:00:00Z', '2026-12-18T10:00:00Z')).toBeTrue();
    });
  });

  describe('votazione chiusa (#204)', () => {
    it('testo del pareggio calcolato dai dati', () => {
      expect(tieMessage({ labels: ['Lecce', 'Polignano'], votes: 2 }, null))
        .toBe('Pareggio sulla meta: Lecce e Polignano hanno 2 voti.');
      expect(tieMessage(null, { labels: ['24 – 26 aprile', '1 – 3 maggio', '8 – 10 maggio'], votes: 1 }))
        .toBe('Pareggio sulle date: 24 – 26 aprile, 1 – 3 maggio e 8 – 10 maggio hanno 1 voto.');
      expect(tieMessage({ labels: ['Bari', 'Ostuni'], votes: 0 }, { labels: ['A', 'B'], votes: 1 }))
        .toBe('Pareggio sulla meta (Bari e Ostuni non hanno voti) e sulle date (A e B hanno 1 voto).');
      expect(tieMessage(null, null)).toBe('');
      expect(tieMessage({ labels: ['Lecce'], votes: 2 }, null)).toBe('Pareggio sulla meta: ora è in testa Lecce con 2 voti.');
    });

    it('chi sceglie nel pareggio', () => {
      expect(chooserText(true, 'Sofia')).toContain('Scegli tu');
      expect(chooserText(false, 'Sofia')).toBe('Sceglie Sofia, che ha creato la proposta, o riapre il voto.');
      expect(chooserText(false, null)).toBe('Sceglie un admin del gruppo, o riapre il voto.');
    });

    it('esito della votazione decisa', () => {
      expect(decidedSummary('Lecce', '24 – 26 aprile', 4, 4)).toBe('Lecce, 24 – 26 aprile · hanno votato tutti');
      expect(decidedSummary('Lecce', '24 – 26 aprile', 3, 4)).toBe('Lecce, 24 – 26 aprile · hanno votato 3 su 4');
      expect(decidedSummary('Lecce', '24 – 26 aprile', 1, 4)).toBe('Lecce, 24 – 26 aprile · ha votato 1 su 4');
      expect(decidedSummary('Lecce', '', 0, 4)).toBe('Lecce · nessuno ha votato');
      expect(decidedSummary('Lecce', '24 – 26 aprile', 1, 1)).toBe('Lecce, 24 – 26 aprile · hai votato tu');
    });

    it('chi crea il viaggio deciso', () => {
      expect(creatorText('Sofia')).toContain('Il viaggio lo crea Sofia');
      expect(creatorText(null)).toContain('un admin del gruppo');
    });
  });

  it('non aggiunge due volte le stesse date', () => {
    const list = [{ startDate: '2027-04-24', endDate: '2027-04-26' }];
    expect(addUniqueRange(list, { startDate: '2027-04-24', endDate: '2027-04-26' }).length).toBe(1);
    expect(addUniqueRange(list, { startDate: '2027-04-24', endDate: '2027-04-27' }).length).toBe(2);
  });
});

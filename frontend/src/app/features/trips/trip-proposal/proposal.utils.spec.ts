import {
  addUniqueRange, deadlineBounds, deadlineError, deadlineErrorText, defaultDeadline, formatDeadlineLong, formatTime, joinOr,
  membersWithYou, suggestedTitle, toLocalInputValue, toOffsetIso, votersSentence,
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

  it('non aggiunge due volte le stesse date', () => {
    const list = [{ startDate: '2027-04-24', endDate: '2027-04-26' }];
    expect(addUniqueRange(list, { startDate: '2027-04-24', endDate: '2027-04-26' }).length).toBe(1);
    expect(addUniqueRange(list, { startDate: '2027-04-24', endDate: '2027-04-27' }).length).toBe(2);
  });
});

import { avatarTone, clampPercent, initials, splitAvatars, splitMatch, stepSegments } from './ui.utils';

describe('ui.utils', () => {
  describe('initials', () => {
    it('usa la prima lettera delle prime due parole', () => {
      expect(initials('Elena Faraci')).toBe('EF');
      expect(initials('marco  rossi bianchi')).toBe('MR');
    });

    it('usa una sola lettera per un nome di una parola', () => {
      expect(initials('Giulia')).toBe('G');
    });

    it('restituisce il fallback per nomi vuoti', () => {
      expect(initials('')).toBe('?');
      expect(initials('   ')).toBe('?');
      expect(initials(null)).toBe('?');
      expect(initials(undefined, 'U')).toBe('U');
    });

    it('non spezza i caratteri fuori dal piano base', () => {
      expect(initials('😀 Luca')).toBe('😀L');
    });

    it('gestisce le lettere accentate', () => {
      expect(initials('élodie ñuñez')).toBe('ÉÑ');
    });
  });

  describe('avatarTone', () => {
    it('alterna pieno, basilico e tinta', () => {
      expect([0, 1, 2, 3, 4].map(avatarTone)).toEqual(['filled', 'secondary', 'tint', 'filled', 'secondary']);
    });

    it('tollera indici negativi o non numerici', () => {
      expect(avatarTone(-1)).toBe('secondary');
      expect(avatarTone(Number.NaN)).toBe('filled');
    });
  });

  describe('splitAvatars', () => {
    it('mostra tutti quando non superano il massimo', () => {
      expect(splitAvatars(['a', 'b', 'c'], 4)).toEqual({ visible: ['a', 'b', 'c'], hidden: 0 });
      expect(splitAvatars(['a', 'b', 'c', 'd'], 4)).toEqual({ visible: ['a', 'b', 'c', 'd'], hidden: 0 });
    });

    it('lascia l\'ultimo posto al +N quando li superano', () => {
      expect(splitAvatars(['a', 'b', 'c', 'd', 'e'], 4)).toEqual({ visible: ['a', 'b', 'c'], hidden: 2 });
    });

    it('con massimo 1 mostra solo il +N', () => {
      expect(splitAvatars(['a', 'b'], 1)).toEqual({ visible: [], hidden: 2 });
    });

    it('riporta un massimo non valido a 1', () => {
      expect(splitAvatars(['a'], 0)).toEqual({ visible: ['a'], hidden: 0 });
      expect(splitAvatars(['a', 'b'], Number.NaN)).toEqual({ visible: [], hidden: 2 });
    });

    it('elenco vuoto', () => {
      expect(splitAvatars([], 3)).toEqual({ visible: [], hidden: 0 });
    });
  });

  describe('stepSegments', () => {
    it('segna i passi fino a quello corrente', () => {
      expect(stepSegments(2, 4)).toEqual([true, true, false, false]);
    });

    it('riporta il passo corrente nei limiti', () => {
      expect(stepSegments(0, 3)).toEqual([false, false, false]);
      expect(stepSegments(9, 3)).toEqual([true, true, true]);
      expect(stepSegments(-2, 2)).toEqual([false, false]);
    });

    it('totale nullo o non valido', () => {
      expect(stepSegments(1, 0)).toEqual([]);
      expect(stepSegments(1, Number.NaN)).toEqual([]);
    });
  });

  describe('clampPercent', () => {
    it('lascia i valori validi', () => {
      expect(clampPercent(0)).toBe(0);
      expect(clampPercent(42.5)).toBe(42.5);
      expect(clampPercent(100)).toBe(100);
    });

    it('riporta i valori fuori intervallo', () => {
      expect(clampPercent(-5)).toBe(0);
      expect(clampPercent(140)).toBe(100);
    });

    it('valori mancanti o non numerici', () => {
      expect(clampPercent(null)).toBe(0);
      expect(clampPercent(undefined)).toBe(0);
      expect(clampPercent(Number.NaN)).toBe(0);
    });
  });

  describe('splitMatch', () => {
    it('separa l\'inizio che corrisponde alla ricerca', () => {
      expect(splitMatch('Porto', 'Port')).toEqual({ match: 'Port', rest: 'o' });
      expect(splitMatch('Porto Cesareo', ' port ')).toEqual({ match: 'Port', rest: 'o Cesareo' });
    });

    it('non bada ad accenti e maiuscole', () => {
      expect(splitMatch('Zürich', 'zur')).toEqual({ match: 'Zür', rest: 'ich' });
    });

    it('senza corrispondenza all\'inizio niente grassetto', () => {
      expect(splitMatch('Oporto', 'port')).toEqual({ match: '', rest: 'Oporto' });
      expect(splitMatch('Porto', '')).toEqual({ match: '', rest: 'Porto' });
      expect(splitMatch('Bra', 'Brasile')).toEqual({ match: '', rest: 'Bra' });
    });
  });
});

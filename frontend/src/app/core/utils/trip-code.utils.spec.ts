import { cleanTripCodeInput, invalidTripCodeChars, isTripCode, normalizeTripCode, tripCodeSlots } from './trip-code.utils';

describe('trip-code.utils', () => {
  describe('normalizeTripCode', () => {
    it('mette in maiuscolo e toglie spazi e trattini', () => {
      expect(normalizeTripCode('abc-def')).toBe('ABCDEF');
      expect(normalizeTripCode(' nap 7k2 ')).toBe('NAP7K2');
      expect(normalizeTripCode('n-a-p\t7k2')).toBe('NAP7K2');
    });

    it('lascia gli altri caratteri e gestisce i valori vuoti', () => {
      expect(normalizeTripCode('ab.cd')).toBe('AB.CD');
      expect(normalizeTripCode('')).toBe('');
      expect(normalizeTripCode(null)).toBe('');
      expect(normalizeTripCode(undefined)).toBe('');
    });
  });

  describe('isTripCode', () => {
    it('riconosce un codice di viaggio anche minuscolo, con spazi o trattini', () => {
      expect(isTripCode('NAP7K2')).toBeTrue();
      expect(isTripCode('nap7k2')).toBeTrue();
      expect(isTripCode('NAP 7K2')).toBeTrue();
      expect(isTripCode('nap-7k2')).toBeTrue();
    });

    it('non scambia per viaggio i codici dei gruppi', () => {
      expect(isTripCode('GRP-ABC234')).toBeFalse();
      expect(isTripCode('grp-ab2345')).toBeFalse();
      expect(isTripCode('GRP-AB')).toBeFalse();
    });

    it('rifiuta lunghezze sbagliate e caratteri ambigui', () => {
      expect(isTripCode('NAP7K')).toBeFalse();
      expect(isTripCode('NAP7K22')).toBeFalse();
      expect(isTripCode('NAP0K2')).toBeFalse();
      expect(isTripCode('NAPOK2')).toBeFalse();
      expect(isTripCode('NAP1K2')).toBeFalse();
      expect(isTripCode('NAPIK2')).toBeFalse();
      expect(isTripCode('NON-ESISTE')).toBeFalse();
      expect(isTripCode('')).toBeFalse();
      expect(isTripCode(null)).toBeFalse();
    });
  });

  describe('cleanTripCodeInput', () => {
    it('tiene solo lettere e cifre in maiuscolo, al massimo 6', () => {
      expect(cleanTripCodeInput('nap')).toBe('NAP');
      expect(cleanTripCodeInput('nap-7k2')).toBe('NAP7K2');
      expect(cleanTripCodeInput(' NAP 7K2 extra')).toBe('NAP7K2');
      expect(cleanTripCodeInput('à!?')).toBe('');
      expect(cleanTripCodeInput(null)).toBe('');
    });

    it('lascia i caratteri ambigui, così si può spiegare perché il codice non va', () => {
      expect(cleanTripCodeInput('no1')).toBe('NO1');
    });
  });

  describe('invalidTripCodeChars', () => {
    it('elenca una volta sola i caratteri che non esistono nei codici', () => {
      expect(invalidTripCodeChars('NAP7K2')).toEqual([]);
      expect(invalidTripCodeChars('O0O1I')).toEqual(['O', '0', '1', 'I']);
    });
  });

  describe('tripCodeSlots', () => {
    it('divide il codice in 6 caselle', () => {
      expect(tripCodeSlots('NAP')).toEqual(['N', 'A', 'P', '', '', '']);
      expect(tripCodeSlots('')).toEqual(['', '', '', '', '', '']);
      expect(tripCodeSlots('NAP7K2')).toEqual(['N', 'A', 'P', '7', 'K', '2']);
    });
  });
});

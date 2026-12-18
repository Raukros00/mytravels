import { hidesTabBar } from './navbar.utils';

describe('navbar.utils', () => {
  describe('hidesTabBar', () => {
    it('nasconde la barra nel flusso di creazione del viaggio', () => {
      expect(hidesTabBar('/trips/new')).toBeTrue();
      expect(hidesTabBar('/trips/new?groupId=12')).toBeTrue();
      expect(hidesTabBar('/trips/new#passo-2')).toBeTrue();
      expect(hidesTabBar('/trips/new/')).toBeTrue();
    });

    it('nasconde la barra in «Proponi al gruppo» (#202)', () => {
      expect(hidesTabBar('/trips/propose')).toBeTrue();
      expect(hidesTabBar('/trips/propose?groupId=12')).toBeTrue();
      expect(hidesTabBar('/trips/proposed')).toBeFalse();
    });

    it('nasconde la barra nella votazione di una proposta (#203)', () => {
      expect(hidesTabBar('/trips/abc-123/vote')).toBeTrue();
      expect(hidesTabBar('/trips/abc-123/vote?x=1')).toBeTrue();
      expect(hidesTabBar('/trips/abc-123/voters')).toBeFalse();
      expect(hidesTabBar('/trips/vote')).toBeFalse();
    });

    it('la lascia sulle altre pagine dei viaggi', () => {
      expect(hidesTabBar('/trips')).toBeFalse();
      expect(hidesTabBar('/trips/42')).toBeFalse();
      expect(hidesTabBar('/trips/42/live')).toBeFalse();
    });

    it('non confonde percorsi che iniziano allo stesso modo', () => {
      expect(hidesTabBar('/trips/newyork')).toBeFalse();
      expect(hidesTabBar('/groups/new')).toBeFalse();
    });

    it('nasconde la barra nell\'ingresso con il codice di un viaggio (#207)', () => {
      expect(hidesTabBar('/join')).toBeTrue();
      expect(hidesTabBar('/join/')).toBeTrue();
      expect(hidesTabBar('/join/NAP7K2')).toBeTrue();
      expect(hidesTabBar('/join/nap-7k2?x=1')).toBeTrue();
      expect(hidesTabBar('/join/nap%207k2')).toBeTrue();
    });

    it('la lascia sul link di un gruppo e su percorsi simili', () => {
      expect(hidesTabBar('/join/GRP-ABC234')).toBeFalse();
      expect(hidesTabBar('/join/NON-ESISTE')).toBeFalse();
      expect(hidesTabBar('/joined')).toBeFalse();
      expect(hidesTabBar('/join/%E0%A4%A')).toBeFalse();
    });

    it('la lascia con un URL vuoto o assente', () => {
      expect(hidesTabBar('')).toBeFalse();
      expect(hidesTabBar(null)).toBeFalse();
      expect(hidesTabBar(undefined)).toBeFalse();
    });
  });
});

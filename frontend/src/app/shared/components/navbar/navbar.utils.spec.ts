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
      expect(hidesTabBar('/trips/proposed/altro')).toBeFalse();
    });

    it('nasconde la barra nella votazione di una proposta (#203)', () => {
      expect(hidesTabBar('/trips/abc-123/vote')).toBeTrue();
      expect(hidesTabBar('/trips/abc-123/vote?x=1')).toBeTrue();
      expect(hidesTabBar('/trips/abc-123/voters')).toBeFalse();
      expect(hidesTabBar('/trips/vote/altro')).toBeFalse();
    });

    it('la lascia sulla lista dei viaggi e su «Vedi tutti»', () => {
      expect(hidesTabBar('/trips')).toBeFalse();
      expect(hidesTabBar('/trips/')).toBeFalse();
      expect(hidesTabBar('/trips?x=1')).toBeFalse();
      expect(hidesTabBar('/trips/all')).toBeFalse();
      expect(hidesTabBar('/trips/all?q=roma')).toBeFalse();
    });

    it('dentro un viaggio la sostituisce la barra del viaggio (#227)', () => {
      expect(hidesTabBar('/trips/42')).toBeTrue();
      expect(hidesTabBar('/trips/42?tab=food')).toBeTrue();
      expect(hidesTabBar('/trips/42/live')).toBeTrue();
      for (const s of ['oggi', 'itinerario', 'food', 'spese', 'gruppo', 'piano']) {
        expect(hidesTabBar(`/trips/42/${s}`)).toBeTrue();
        expect(hidesTabBar(`/trips/42/${s}?now=2026-07-03T10:30`)).toBeTrue();
      }
      expect(hidesTabBar('/trips/42/altro')).toBeFalse();
    });

    it('non confonde percorsi che iniziano allo stesso modo', () => {
      // Un id che inizia come un percorso fisso è comunque un viaggio.
      expect(hidesTabBar('/trips/newyork')).toBeTrue();
      expect(hidesTabBar('/trips/allora/food')).toBeTrue();
      expect(hidesTabBar('/groups/new')).toBeFalse();
      expect(hidesTabBar('/groups/42/food')).toBeFalse();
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

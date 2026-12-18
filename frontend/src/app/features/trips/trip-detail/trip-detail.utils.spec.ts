import { parseDetailTab } from './trip-detail.utils';

describe('trip-detail.utils', () => {
  describe('parseDetailTab', () => {
    it('riconosce le schede del dettaglio', () => {
      expect(parseDetailTab('food')).toBe('food');
      expect(parseDetailTab('activities')).toBe('activities');
      expect(parseDetailTab('expenses')).toBe('expenses');
    });

    it('ignora valori mancanti o sconosciuti', () => {
      expect(parseDetailTab(null)).toBeNull();
      expect(parseDetailTab(undefined)).toBeNull();
      expect(parseDetailTab('')).toBeNull();
      expect(parseDetailTab('FOOD')).toBeNull();
      expect(parseDetailTab('admin')).toBeNull();
    });
  });
});

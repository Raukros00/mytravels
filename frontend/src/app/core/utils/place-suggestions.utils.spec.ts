import { PlaceSuggestion } from '../models/suggestion.model';
import { PRESELECTED, defaultSelection, suggestionToActivity } from './place-suggestions.utils';

const MOZIA: PlaceSuggestion = {
  id: 'Q962184', name: ' Mozia ', category: 'monument',
  description: "Mozia fu un'antica città fenicia, sita sull'isola di San Pantaleo.",
  sourceUrl: 'https://it.wikipedia.org/wiki/Mozia', lat: 37.8672, lng: 12.4686, address: 'Contrada Spagnola, Marsala'
};

describe('place-suggestions.utils', () => {
  it('suggestionToActivity: attività nel backlog con posizione, indirizzo e fonte Wikipedia nelle note', () => {
    const a = suggestionToActivity(MOZIA);
    expect(a).toEqual(jasmine.objectContaining({
      name: 'Mozia', category: 'monument', address: 'Contrada Spagnola, Marsala',
      coordinates: { lat: 37.8672, lng: 12.4686 }, assignedDay: null, ticketsRequired: false, bookingRequired: false
    }));
    expect(a.notes).toBe("Mozia fu un'antica città fenicia, sita sull'isola di San Pantaleo.\n\n"
      + 'Fonte: Wikipedia (CC BY-SA) – https://it.wikipedia.org/wiki/Mozia');
  });

  it('suggestionToActivity: categoria sconosciuta → other; senza indirizzo, descrizione o coordinate valide', () => {
    const a = suggestionToActivity({ ...MOZIA, category: 'boh' as never, address: '', description: '  ', lat: NaN });
    expect(a.category).toBe('other');
    expect(a.address).toBe('');
    expect(a.coordinates).toBeUndefined();
    expect(a.notes).toBe('Fonte: Wikipedia (CC BY-SA) – https://it.wikipedia.org/wiki/Mozia');
  });

  it('defaultSelection: i primi della lista, al massimo PRESELECTED', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ ...MOZIA, id: `Q${i}` }));
    expect([...defaultSelection(many)]).toEqual(['Q0', 'Q1', 'Q2', 'Q3', 'Q4'].slice(0, PRESELECTED));
    expect(defaultSelection([MOZIA]).has('Q962184')).toBeTrue();
    expect(defaultSelection([]).size).toBe(0);
  });
});

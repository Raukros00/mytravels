import { uniq } from '../support/e2e';
import { GROUPS } from '../support/users';

/**
 * #228 Mappa delle tappe in stile Mercato sopra «Le tappe di oggi» (Oggi) e sopra le tappe del giorno (Itinerario):
 * segnaposto numerati come nell'elenco con lo stato delle righe, percorso della giornata, partenza (#181) e alloggio,
 * etichetta riassuntiva, popup con le informazioni della riga, compatta e aperta più grande al tocco.
 * La logica dei punti ha gli unit test in src/app/features/trips/trip-detail/trip-map.utils.spec.ts; l'escape dei
 * popup è in security-xss.cy.ts.
 *
 * Viaggio di prova a Marsala, 15–16 settembre 2031, giorno 1:
 *  1. Cantine Florio 09:00–10:00 (fatta), 2. Senza posizione 11:00–12:00, 3. Trattoria a pranzo (12:30–14:00),
 *  4. Saline 15:00–16:00; partenza da Casa, alloggio Baglio. Alle 13:00 la Trattoria è in corso.
 */
const DAY1 = '2031-09-15';
const MARSALA = { lat: 37.79823, lng: 12.43601 };
const CASA = { lat: 37.80, lng: 12.45 };
const BAGLIO = { lat: 37.79, lng: 12.42 };

interface MapTrip { id: string; title: string }

function activity(name: string, extra: Record<string, unknown> = {}) {
  return { name, category: 'monument', address: 'Marsala', ticketsRequired: false, bookingRequired: false, assignedDay: 1, ...extra };
}

function createMapTrip(): Cypress.Chainable<MapTrip> {
  const title = uniq('E2E Mappa');
  return cy.createTrip('admin', GROUPS.esploratori, {
    title, destination: 'Marsala', country: 'Italia', destinationLat: MARSALA.lat, destinationLng: MARSALA.lng,
    startDate: DAY1, endDate: '2031-09-16',
  }).then(trip => {
    const base = `/api/v1/trips/${trip.id}`;
    cy.api<any>('admin', 'POST', `${base}/activities`,
      activity('Cantine Florio', { startTime: '09:00', endTime: '10:00', coordinates: { lat: 37.7952, lng: 12.4339 } }))
      .then(a => cy.api('admin', 'PUT', `${base}/activities/${a.id}`, { ...a, isCompleted: true }));
    cy.api('admin', 'POST', `${base}/activities`, activity('Senza posizione', { startTime: '11:00', endTime: '12:00' }));
    cy.api('admin', 'POST', `${base}/places-to-eat`, {
      name: 'Trattoria', category: 'lunch', priceRange: '€€', address: 'Via Roma 1, Marsala', bookingRequired: false,
      assignedDay: 1, assignedMeal: 'lunch', coordinates: { lat: 37.7990, lng: 12.4370 }
    });
    cy.api('admin', 'POST', `${base}/activities`,
      activity('Saline', { startTime: '15:00', endTime: '16:00', coordinates: { lat: 37.8650, lng: 12.4850 } }));
    cy.api('admin', 'PUT', `${base}/days/1/start`, { name: 'Casa', address: 'Via Libertà 1, Marsala', coordinates: CASA, travelMode: 'walking' });
    cy.api('admin', 'PUT', `${base}/accommodation`, { name: 'Baglio', address: 'Via Mazzini 1, Marsala', coordinates: BAGLIO });
    return cy.wrap({ id: trip.id as string, title });
  });
}

function openAt(trip: MapTrip, section: 'oggi' | 'itinerario', time = '13:00') {
  const [y, m, d] = DAY1.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  cy.clock(new Date(y, m - 1, d, h, mi), ['Date']);
  cy.visit(`/trips/${trip.id}/${section}`);
  cy.contains('h1', trip.title).should('be.visible');
}

const map = () => cy.get('[data-cy="stops-map"]');
const pin = (state: string) => map().find(`.mmap-pin--${state}`);

describe('Mappa delle tappe (#228)', () => {
  let trip: MapTrip;

  before(() => {
    cy.login('admin');
    createMapTrip().then(t => (trip = t));
  });

  beforeEach(() => cy.login('admin'));

  it('Oggi: sopra la giornata, segnaposto numerati con lo stato delle righe, partenza, alloggio e percorso', () => {
    openAt(trip, 'oggi');
    map().scrollIntoView().should('be.visible');
    // Subito sopra «Le tappe di oggi».
    map().then($map => cy.get('[data-cy="live-day"]').then($day => {
      expect($map[0].compareDocumentPosition($day[0]) & Node.DOCUMENT_POSITION_FOLLOWING, 'mappa prima della giornata').to.be.greaterThan(0);
    }));
    map().find('.mmap').should('have.attr', 'aria-label', 'Mappa delle tappe di oggi: 3 luoghi, 1 fatto');

    // Numeri come nell'elenco: la tappa senza posizione (2) non c'è ma non cambia la numerazione.
    pin('done').should('have.length', 1).and('have.text', '1');
    pin('next').should('have.length', 1).and('have.text', '3');
    pin('todo').should('have.length', 1).and('have.text', '4');
    map().find('.mmap-pin__n').should('not.contain.text', '2');
    pin('start').should('have.length', 1);
    pin('hotel').should('have.length', 1);
    map().find('.leaflet-marker-icon[title="3. Trattoria · prossima"]').should('exist');
    map().find('.leaflet-marker-icon[title="Casa · Partenza della giornata"]').should('exist');
    map().find('path.mmap-route').should('have.length', 1);
    // Tile più tenui con il filtro CSS, nessun servizio nuovo.
    map().find('.leaflet-tile-pane').should('have.css', 'filter').and('not.eq', 'none');
  });

  it('compatta e ferma; il bottone o un tocco la aprono più grande, Esc la richiude; il popup ha i dati della riga', () => {
    openAt(trip, 'oggi');
    map().scrollIntoView().should('have.attr', 'data-expanded', 'false');
    map().invoke('outerHeight').should('be.lte', 260);
    map().find('.leaflet-control-zoom').should('not.be.visible');

    map().find('button[aria-label="Apri la mappa più grande"]').should('have.attr', 'aria-expanded', 'false').click();
    map().should('have.attr', 'data-expanded', 'true').invoke('outerHeight').should('be.gt', 300);
    map().find('.leaflet-control-zoom').should('be.visible');
    map().find('button[aria-label="Riduci la mappa"]').should('have.attr', 'aria-expanded', 'true');
    map().trigger('keydown', { key: 'Escape' });
    map().should('have.attr', 'data-expanded', 'false');

    // Il tocco su un segnaposto apre la mappa più grande e il suo popup.
    pin('next').click({ force: true });
    map().should('have.attr', 'data-expanded', 'true');
    cy.get('.leaflet-popup-content').within(() => {
      cy.contains('.mmap-popup__title', '3. Trattoria');
      cy.contains('.mmap-popup__meta', '12:30–14:00 · prossima');
      cy.contains('.mmap-popup__address', 'Via Roma 1, Marsala');
      cy.contains('a', 'Indicazioni').should('have.attr', 'href').and('contain', 'google.com/maps');
    });
  });

  it('segnando la tappa come fatta il segnaposto e l\'etichetta si aggiornano', () => {
    createMapTrip().then(fresh => {
      openAt(fresh, 'oggi');
      cy.get('[data-cy="live-now"]').contains('button', 'Fatto').click();
      cy.toast('"Trattoria" fatto ✓').should('be.visible');
      map().scrollIntoView().find('.mmap').should('have.attr', 'aria-label', 'Mappa delle tappe di oggi: 3 luoghi, 2 fatti');
      pin('done').should('have.length', 2);
      pin('next').should('have.text', '4');
    });
  });

  it('Itinerario: la mappa del giorno con fatte e da fare e la partenza della giornata', () => {
    openAt(trip, 'itinerario', '08:00');
    map().scrollIntoView().find('.mmap').should('have.attr', 'aria-label', 'Mappa delle tappe del giorno 1: 3 luoghi, 1 fatto');
    pin('done').should('have.text', '1');
    pin('todo').should('have.length', 2);
    pin('start').should('have.length', 1);
    // Giorno 2 senza tappe: la mappa lo dice.
    cy.contains('button', 'Giorno 2').click();
    map().find('.mmap').should('have.attr', 'aria-label', 'Mappa delle tappe del giorno 2: 0 luoghi, 0 fatti');
    map().should('contain.text', 'Nessuna tappa di questo giorno ha una posizione sulla mappa.');
  });

  it('su telefono la mappa resta nello schermo e la pagina non scorre in orizzontale', () => {
    cy.viewport('iphone-x');
    openAt(trip, 'oggi');
    // Su telefono la mappa è sotto «Adesso»: si carica quando entra nello schermo (@defer on viewport).
    cy.get('.today-map').scrollIntoView();
    map().scrollIntoView().should('be.visible').then($m => {
      const r = $m[0].getBoundingClientRect();
      const width = $m[0].ownerDocument.documentElement.clientWidth;
      expect(r.left).to.be.gte(0);
      expect(r.right).to.be.lte(width);
    });
    cy.document().then(doc => expect(doc.documentElement.scrollWidth).to.be.lte(doc.documentElement.clientWidth));
  });
});

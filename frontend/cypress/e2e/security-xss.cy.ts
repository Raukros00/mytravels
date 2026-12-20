import { uniq } from '../support/e2e';
import { GROUPS } from '../support/users';

/**
 * #187 I testi delle tappe scritti dai membri non diventano HTML: il popup della mappa (Leaflet, innerHTML)
 * li mostra come testo e non esegue codice.
 */
const PAYLOAD = '<img src=x onerror="window.__xss = 1">Museo';
const NOTES = '<script>window.__xss = 2</script>Note';

describe('Sicurezza – testi delle tappe sulla mappa', () => {
  beforeEach(() => cy.login('admin'));

  it('nome, indirizzo e note con HTML restano testo nel popup e non eseguono codice', () => {
    cy.createTrip('admin', GROUPS.esploratori, {
      title: uniq('E2E XSS'), destination: 'Barcellona', country: 'Spagna', destinationLat: 41.38879, destinationLng: 2.15899,
    }).then(trip => {
      cy.api('admin', 'POST', `/api/v1/trips/${trip.id}/activities`, {
        name: PAYLOAD, category: 'museum', address: '"><b>Indirizzo</b>', notes: NOTES, ticketsRequired: false,
        bookingRequired: false, assignedDay: 1, startTime: '10:00', coordinates: { lat: 41.38522, lng: 2.18089 },
      });
      cy.visit(`/trips/${trip.id}`);
      // Mappa delle tappe Mercato (#228): segnaposto numerato, anche nel titolo il nome resta testo.
      cy.get('[data-cy="stops-map"] .leaflet-marker-icon').should('have.length', 1)
        .and('have.attr', 'title', `1. ${PAYLOAD} · da fare`)
        .click({ force: true });
      cy.get('.leaflet-popup-content .popup-title').should('contain.text', PAYLOAD);
      cy.get('.leaflet-popup-content .popup-address').should('contain.text', '"><b>Indirizzo</b>');
      cy.get('.leaflet-popup-content').should('contain.text', NOTES);
      cy.get('.leaflet-popup-content img, .leaflet-popup-content script, .leaflet-popup-content b').should('not.exist');
      cy.window().its('__xss').should('be.undefined');
    });
  });
});

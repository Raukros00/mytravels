import { uniq } from '../support/e2e';
import { GROUPS } from '../support/users';
import { openSection } from '../support/trip-sections';
import { activityRow, addActivityButton, openActivityRow } from '../support/trip-plan';
import { openFoodRow } from '../support/trip-food';

/**
 * #179 Modifica del viaggio (nome e dettagli), delle attività e dei ristoranti dopo la creazione.
 * I permessi (non membro → 404) sono già coperti da security-trips.cy.ts.
 */
const BARCELLONA = { lat: 41.38879, lng: 2.15899 };
const MARSALA = {
  id: '2524245', name: 'Marsala', intlName: 'Marsala', region: 'Sicilia', country: 'Italia', countryCode: 'IT',
  lat: 37.79823, lng: 12.43601,
};
const BASE = {
  destination: 'Barcellona', country: 'Spagna', destinationPlaceId: '3128760', destinationIntlName: 'Barcelona',
  destinationLat: BARCELLONA.lat, destinationLng: BARCELLONA.lng, startDate: '2027-06-10', endDate: '2027-06-13',
  notes: 'Note iniziali',
};

function openTrip() {
  const title = uniq('E2E Modifica');
  return cy.createTrip('admin', GROUPS.esploratori, { title, ...BASE }).then(trip => {
    // Oggi prima della partenza: nome e foto del viaggio, con «Modifica viaggio» (#227).
    cy.visit(`/trips/${trip.id}/oggi`);
    cy.contains('h1', title).should('be.visible');
    return cy.wrap({ id: trip.id as string, title });
  });
}

describe('Modifica del viaggio', () => {
  beforeEach(() => cy.login('admin'));

  it('nome, date, budget e note si modificano; la destinazione invariata mantiene il luogo', () => {
    openTrip().then(({ id, title }) => {
      // Dal menu della testata (lo stesso modale della foto di Oggi).
      cy.get('button[aria-label="Menu del viaggio"]').click();
      cy.get('[role="dialog"]').contains('button', 'Modifica il viaggio').click();
      cy.dialog('Modifica viaggio').within(() => {
        cy.get('#edit_title').should('have.value', title).clear().type(`${title} bis`);
        cy.get('#edit_destination').should('have.value', 'Barcellona');
        cy.get('#edit_end').should('have.value', '2027-06-13').clear().type('2027-06-15');
        cy.get('#edit_budget').clear().type('750');
        cy.get('#edit_notes').should('have.value', 'Note iniziali').clear().type('Portare la crema solare');
        cy.contains('button', 'Salva modifiche').click();
      });
      cy.toast('Viaggio aggiornato!').should('be.visible');
      cy.contains('h1', `${title} bis`).should('be.visible');
      cy.apiUntil('admin', `/api/v1/trips/${id}`, t => {
        expect(t).to.include({
          title: `${title} bis`, endDate: '2027-06-15', budgetEstimate: 750, notes: 'Portare la crema solare',
          destination: 'Barcellona', destinationPlaceId: '3128760', destinationLat: BARCELLONA.lat,
        });
      });
    });
  });

  it('una nuova destinazione scelta dai suggerimenti porta con sé luogo, nazione e coordinate', () => {
    cy.intercept('GET', '/api/v1/places/search*', { body: { enabled: true, results: [MARSALA] } }).as('cities');
    openTrip().then(({ id }) => {
      cy.get('button[aria-label="Modifica viaggio"]').click();
      cy.dialog('Modifica viaggio').within(() => {
        cy.get('#edit_destination').clear().type('Marsa');
        cy.wait('@cities');
        cy.get('#edit_destination-options [role="option"]').first().should('contain', 'Marsala').click();
        cy.get('#edit_destination').should('have.value', 'Marsala');
        cy.get('#edit_country').should('have.value', 'Italia');
        cy.contains('button', 'Salva modifiche').click();
      });
      cy.toast('Viaggio aggiornato!').should('be.visible');
      cy.apiUntil('admin', `/api/v1/trips/${id}`, t => {
        expect(t).to.include({
          destination: 'Marsala', country: 'Italia', countryCode: 'IT', destinationPlaceId: MARSALA.id,
          destinationLat: MARSALA.lat, destinationLng: MARSALA.lng,
        });
      });
    });
  });

  it('non si possono togliere giorni con tappe pianificate; date invertite bloccate', () => {
    openTrip().then(({ id }) => {
      cy.api('admin', 'POST', `/api/v1/trips/${id}/activities`, {
        name: 'Sagrada Família', category: 'monument', address: '', ticketsRequired: false, bookingRequired: false,
        assignedDay: 4,
      });
      cy.reload();
      cy.get('button[aria-label="Modifica viaggio"]').click();
      cy.dialog('Modifica viaggio').within(() => {
        cy.get('#edit_end').clear().type('2027-06-12');
        cy.get('[data-cy="edit-stops-outside"]').should('contain', 'Sagrada Família').and('contain', 'giorno 4');
        cy.contains('button', 'Salva modifiche').should('be.disabled');

        cy.get('#edit_end').clear().type('2027-06-09');
        cy.contains('[role="alert"]', 'La data di fine non può precedere la data di inizio.').should('be.visible');
        cy.contains('button', 'Salva modifiche').should('be.disabled');

        cy.get('#edit_end').clear().type('2027-06-14');
        cy.get('[role="alert"]').should('not.exist');
        cy.contains('button', 'Salva modifiche').should('be.enabled').click();
      });
      cy.apiUntil('admin', `/api/v1/trips/${id}`, t => expect(t.endDate).to.eq('2027-06-14'));
    });
  });

  it('"Annulla" non cambia nulla', () => {
    openTrip().then(({ id, title }) => {
      cy.get('button[aria-label="Modifica viaggio"]').click();
      cy.dialog('Modifica viaggio').within(() => {
        cy.get('#edit_title').clear().type('Titolo da scartare');
        cy.contains('button', 'Annulla').click();
      });
      cy.contains('h1', title).should('be.visible');
      cy.api('admin', 'GET', `/api/v1/trips/${id}`).its('title').should('eq', title);
    });
  });
});

describe('Modifica di attività e ristoranti', () => {
  beforeEach(() => cy.login('admin'));

  it('attività: i dati cambiano, giorno e orario restano; la posizione salvata resta se l\'indirizzo non cambia', () => {
    openTrip().then(({ id }) => {
      cy.api('admin', 'POST', `/api/v1/trips/${id}/activities`, {
        name: 'Museu Picasso', category: 'museum', address: 'Carrer de Montcada 15', ticketsRequired: true,
        ticketPrice: 12, bookingRequired: false, notes: 'Gratis la domenica', assignedDay: 2, startTime: '10:00',
        coordinates: { lat: 41.38522, lng: 2.18089 },
      });
      cy.reload();
      openSection('Piano');
      openActivityRow('Museu Picasso').find('button[aria-label="Modifica attività: Museu Picasso"]').click();
      cy.dialog('Modifica Attrazione').within(() => {
        cy.get('#act_name').should('have.value', 'Museu Picasso').clear().type('Museo Picasso');
        cy.get('#act_address').should('have.value', 'Carrer de Montcada 15');
        cy.contains('Posizione sulla mappa').should('be.visible');
        cy.get('#act_price').should('have.value', '12').clear().type('15');
        cy.get('#act_notes').should('have.value', 'Gratis la domenica').clear().type('Prenotare online');
        cy.contains('button', 'Salva modifiche').click();
      });
      cy.toast('Attrazione aggiornata!').should('be.visible');
      cy.contains('[data-cy="activity-name"]', 'Museo Picasso').should('be.visible');
      // Giorno e orario restano: la riga è ancora tra quelle già nei giorni.
      activityRow('Museo Picasso').find('[data-cy="activity-day"]').should('contain.text', 'Giorno 2').and('contain.text', '10:00');
      cy.apiUntil('admin', `/api/v1/trips/${id}`, t => {
        expect(t.activities).to.have.length(1);
        expect(t.activities[0]).to.include({
          name: 'Museo Picasso', ticketPrice: 15, notes: 'Prenotare online', assignedDay: 2, startTime: '10:00',
        });
        expect(t.activities[0].coordinates).to.deep.equal({ lat: 41.38522, lng: 2.18089 });
      });

      // Riaperta per aggiungerne una nuova: il form è vuoto.
      addActivityButton().click();
      cy.dialog('Aggiungi Attrazione / Cosa da Vedere').within(() => {
        cy.get('#act_name').should('have.value', '');
        cy.contains('button', 'Annulla').click();
      });
    });
  });

  it('ristorante: cambiare l\'indirizzo a mano toglie la posizione vecchia', () => {
    openTrip().then(({ id }) => {
      cy.api('admin', 'POST', `/api/v1/trips/${id}/places-to-eat`, {
        name: 'Cervecería Catalana', category: 'lunch', priceRange: '€€', address: 'Carrer de Mallorca 236',
        bookingRequired: true, assignedDay: 1, coordinates: { lat: 41.39237, lng: 2.16216 },
      });
      cy.reload();
      openSection('Food');
      openFoodRow('Cervecería Catalana').find('button[aria-label="Modifica: Cervecería Catalana"]').click();
      cy.dialog('Modifica Locale').within(() => {
        cy.get('#food_name').should('have.value', 'Cervecería Catalana');
        cy.contains('Posizione sulla mappa').should('be.visible');
        cy.get('#food_address').clear().type('Passeig de Gràcia 1').blur();
        cy.contains('Posizione mancante').should('be.visible');
        cy.contains('button', 'Salva modifiche').click();
      });
      cy.toast('Locale aggiornato!').should('be.visible');
      cy.apiUntil('admin', `/api/v1/trips/${id}`, t => {
        expect(t.placesToEat[0]).to.include({
          name: 'Cervecería Catalana', address: 'Passeig de Gràcia 1', assignedDay: 1, bookingRequired: true,
        });
        expect(t.placesToEat[0].coordinates ?? null).to.eq(null);
      });
    });
  });
});

import { uniq } from '../support/e2e';
import { GROUPS } from '../support/users';
import { openSection, openSectionFromMenu, shouldBeInSection } from '../support/trip-sections';
import { activityNames, activityRow, openActivityRow, planFlights, planHotel, planTransfers } from '../support/trip-plan';

/**
 * #238 Sezione «Piano» in stile Mercato: logistica (voli, alloggio con posizione, spostamenti) e cose da vedere,
 * prima quelle da pianificare e poi quelle già nei giorni. Su desktop è una scheda, su telefono nel menu della testata.
 */
const HOTEL = {
  name: 'Hotel Arts', address: 'Carrer de la Marina 19-21, Barcellona', coordinates: { lat: 41.38681, lng: 2.19626 },
  checkInDate: '2027-06-10', checkInTime: '15:00', checkOutDate: '2027-06-12', checkOutTime: '11:00',
  bookingCode: 'ARTS-77', phoneOrContact: '+34 93 221 10 00', notes: 'Deposito bagagli gratuito',
};

/** Viaggio con logistica e tre cose da vedere: due da pianificare e una nel giorno 2. */
function planTrip() {
  const title = uniq('E2E Piano');
  return cy.createTrip('admin', GROUPS.esploratori, { title, startDate: '2027-06-10', endDate: '2027-06-12' }).then(trip => {
    const id = trip.id as string;
    cy.api('admin', 'PUT', `/api/v1/trips/${id}/flights`, {
      outboundFlight: {
        airline: 'Vueling', flightNumber: 'VY6101', departureAirport: 'FCO', departureCity: 'Roma',
        departureDateTime: '2027-06-10T07:20', arrivalAirport: 'BCN', arrivalCity: 'Barcellona',
        arrivalDateTime: '2027-06-10T09:05', bookingReference: 'PNR123',
      },
    });
    cy.api('admin', 'PUT', `/api/v1/trips/${id}/accommodation`, HOTEL);
    cy.api('admin', 'PUT', `/api/v1/trips/${id}/transfers`, {
      recommendedOption: 'metro', passRequired: true, passDetails: 'T-Casual 10 viaggi',
      estimatedDuration: '35 minuti', estimatedCost: '5,50 €', instructions: 'Linea L9 Sud fino a Zona Universitària',
      taxiVsUberAdvice: 'Taxi a tariffa fissa in quattro con le valigie',
    });
    cy.api('admin', 'POST', `/api/v1/trips/${id}/activities`, {
      name: 'Sagrada Família', category: 'monument', address: 'Carrer de Mallorca 401, Barcellona', ticketsRequired: true,
      ticketPrice: 26, bookingRequired: true, bookingUrl: 'https://example.org/sagrada', openingHours: '09:00 - 18:00',
      closingDays: 'lunedì', notes: 'Torri su prenotazione',
    });
    cy.api('admin', 'POST', `/api/v1/trips/${id}/activities`, {
      name: 'Bunkers del Carmel', category: 'nature', address: 'Carrer de Marià Labèrnia, Barcellona',
      ticketsRequired: false, bookingRequired: false,
    });
    cy.api('admin', 'POST', `/api/v1/trips/${id}/activities`, {
      name: 'Museu Picasso', category: 'museum', address: 'Carrer de Montcada 15', ticketsRequired: true,
      ticketPrice: 12, bookingRequired: false, assignedDay: 2, startTime: '10:00', endTime: '12:00',
    });
    cy.visit(`/trips/${id}/piano`);
    cy.contains('h1', title).should('be.visible');
    return cy.wrap(id);
  });
}

describe('Piano – desktop', () => {
  beforeEach(() => cy.login('admin'));

  it('logistica: voli, alloggio con indicazioni e mappa, spostamenti; ognuno apre la sua modale', () => {
    planTrip().then(() => {
      shouldBeInSection('Piano');
      planFlights().find('[data-cy="plan-flight-outbound"]')
        .should('contain.text', 'Andata').and('contain.text', 'VY6101')
        .and('contain.text', 'FCO').and('contain.text', 'BCN')
        .and('contain.text', 'Vueling').and('contain.text', '07:20').and('contain.text', 'PNR123');
      planFlights().find('[data-cy="plan-flight-return"]').should('not.exist');

      planHotel().find('[data-cy="plan-hotel-name"]').should('have.text', HOTEL.name);
      planHotel().should('contain.text', HOTEL.address).and('contain.text', 'dalle 15:00').and('contain.text', 'entro le 11:00')
        .and('contain.text', 'ARTS-77').and('contain.text', HOTEL.phoneOrContact).and('contain.text', HOTEL.notes);
      planHotel().contains('a', "Indicazioni per l'alloggio").should('have.attr', 'href').and('contain', 'google.com/maps');
      // Posizione dell'alloggio (#178): la mappa arriva quando la scheda è sullo schermo.
      planHotel().find('[data-cy="plan-hotel-map"]').scrollIntoView().should('be.visible')
        .find('[aria-label="Posizione dell\'alloggio: Hotel Arts"]').should('exist');

      planTransfers().find('[data-cy="plan-transfer-option"]').should('have.text', 'Metropolitana');
      planTransfers().should('contain.text', '35 minuti').and('contain.text', '5,50 €').and('contain.text', 'T-Casual 10 viaggi')
        .and('contain.text', 'Linea L9 Sud').and('contain.text', 'Taxi a tariffa fissa');

      // Le modali di sempre, con i dati salvati.
      cy.get('[data-cy="plan-edit-flights"]').click();
      cy.dialog('Dettagli Voli A/R').within(() => {
        cy.get('input[formControlName="outFlightNum"]').should('have.value', 'VY6101');
        cy.get('button[aria-label="Chiudi modale"]').click();
      });
      cy.get('[data-cy="plan-edit-hotel"]').click();
      cy.dialog('Dettagli Alloggio & Hotel').within(() => {
        cy.get('#accom_name').should('have.value', HOTEL.name);
        cy.contains('Posizione sulla mappa').should('be.visible');
        cy.get('button[aria-label="Chiudi modale"]').click();
      });
      cy.get('[data-cy="plan-edit-transfers"]').click();
      cy.dialog('Spostamenti Aeroporto → Hotel').within(() => {
        cy.get('input[formControlName="estimatedDuration"]').should('have.value', '35 minuti');
        cy.get('button[aria-label="Chiudi modale"]').click();
      });
      cy.get('[role="dialog"]').should('not.exist');
    });
  });

  it('cose da vedere: prima da pianificare, poi nei giorni; dettagli, indicazioni e pianifica', () => {
    planTrip().then(id => {
      cy.get('[data-cy="plan-count"]').should('contain.text', '3 cose da vedere · 2 da pianificare');
      cy.get('[data-cy="plan-to-plan"] [data-cy="activity-name"]').then($n => {
        expect([...$n].map(n => n.textContent!.trim())).to.deep.eq(['Bunkers del Carmel', 'Sagrada Família']);
      });
      cy.get('[data-cy="plan-planned"]').within(() => {
        activityRow('Museu Picasso').find('[data-cy="activity-day"]').should('contain.text', 'Giorno 2 · 10:00–12:00');
      });
      activityRow('Sagrada Família').should('contain.text', 'Monumento').and('contain.text', 'Biglietto €26').and('contain.text', 'Da prenotare');
      activityRow('Bunkers del Carmel').should('contain.text', 'Ingresso gratuito');

      // Aperta: dettagli e azioni; le altre restano chiuse.
      openActivityRow('Sagrada Família').within(() => {
        cy.contains('Carrer de Mallorca 401').should('be.visible');
        cy.contains('09:00 - 18:00').should('be.visible');
        cy.contains('Chiuso: lunedì').should('be.visible');
        cy.contains('Torri su prenotazione').should('be.visible');
        cy.contains('a', 'Prenota online').should('have.attr', 'href', 'https://example.org/sagrada');
        cy.contains('a', 'Indicazioni').should('have.attr', 'href').and('contain', 'google.com/maps');
        cy.get('button[aria-label="Modifica attività: Sagrada Família"]').should('be.visible');
        cy.get('button[aria-label="Elimina attività: Sagrada Família"]').should('be.visible');
        cy.contains('button', 'Pianifica').click();
      });
      cy.dialog('Pianifica nel Giorno').within(() => {
        cy.contains('strong', 'Sagrada Família');
        cy.get('select').select('1');
        cy.get('#assign_start').type('09:00');
        cy.get('#assign_end').type('11:00');
        cy.contains('button', 'Conferma').click();
      });
      // Passa tra quelle già nei giorni, prima del giorno 2.
      cy.get('[data-cy="plan-count"]').should('contain.text', '3 cose da vedere · 1 da pianificare');
      cy.get('[data-cy="plan-planned"] [data-cy="activity-name"]').then($n => {
        expect([...$n].map(n => n.textContent!.trim())).to.deep.eq(['Sagrada Família', 'Museu Picasso']);
      });
      cy.apiUntil('admin', `/api/v1/trips/${id}`, t => {
        const sagrada = t.activities.find((a: any) => a.name === 'Sagrada Família');
        expect(sagrada).to.include({ assignedDay: 1, startTime: '09:00', endTime: '11:00' });
      });

      // Dal gruppo già nei giorni si cambia giorno.
      openActivityRow('Museu Picasso').contains('button', 'Giorno 2').click();
      cy.dialog('Pianifica nel Giorno').within(() => {
        cy.get('select').should('have.value', '2').select('3');
        cy.contains('button', 'Conferma').click();
      });
      activityRow('Museu Picasso').find('[data-cy="activity-day"]').should('contain.text', 'Giorno 3');
      cy.apiUntil('admin', `/api/v1/trips/${id}`, t =>
        expect(t.activities.find((a: any) => a.name === 'Museu Picasso')).to.include({ assignedDay: 3 }));

      // La ricerca vale per entrambi i gruppi.
      cy.get('[data-cy="plan-search"]').type('picasso');
      activityNames().should('have.length', 1);
      cy.get('[data-cy="plan-to-plan"]').should('not.exist');
      cy.contains('Tutto pianificato').should('be.visible');
    });
  });

  it('i link vecchi della logistica (?tab=hotel, ?tab=flights) aprono Piano', () => {
    planTrip().then(id => {
      for (const tab of ['hotel', 'flights', 'activities']) {
        cy.visit(`/trips/${id}?tab=${tab}`);
        cy.location('pathname').should('eq', `/trips/${id}/piano`);
        planHotel().should('be.visible');
      }
      openSection('Food');
      openSection('Piano');
      planFlights().should('be.visible');
    });
  });
});

describe('Piano – telefono', () => {
  beforeEach(() => {
    cy.viewport('iphone-x');
    cy.login('admin');
  });

  it('dal menu della testata: niente scorrimento orizzontale, campi ≥16px, azioni raggiungibili', () => {
    planTrip().then(id => {
      cy.visit(`/trips/${id}/oggi`);
      openSectionFromMenu('Piano');
      planHotel().should('be.visible');
      cy.document().then(doc => {
        expect(doc.documentElement.scrollWidth, 'nessuno scorrimento orizzontale').to.be.at.most(doc.documentElement.clientWidth);
      });
      cy.get('[data-cy="plan-search"]').should($i => {
        expect(parseFloat(getComputedStyle($i[0]).fontSize), 'niente zoom di iOS').to.be.gte(16);
      });
      openActivityRow('Sagrada Família').within(() => {
        cy.contains('button', 'Pianifica').scrollIntoView().should('be.visible');
        cy.get('button[aria-label="Elimina attività: Sagrada Família"]').scrollIntoView().should('be.visible');
      });
      // In fondo, l'aggiunta sta sopra la barra del viaggio.
      cy.get('[data-cy="plan-add"]').scrollIntoView().should('be.visible').click();
      cy.dialog('Aggiungi Attrazione').should('be.visible').find('button[aria-label="Chiudi modale"]').click();
      cy.get('[role="dialog"]').should('not.exist');
    });
  });
});

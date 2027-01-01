import { TestTrip, addPlace, inDays, tripWith } from '../support/trip-api';
import { shouldBeInSection } from '../support/trip-sections';

/**
 * #231 Itinerario in stile Mercato: giorni del viaggio (data, tappe, «oggi», volo), la giornata con «3 tappe ·
 * 1 fatta · km a piedi», spostamenti tra le tappe, la cena «da decidere» (#235) con il voto, «Modifica» (#179),
 * «Aggiungi una tappa» e, su desktop, l'anteprima di domani. Ordine, orari, sposta, partenza e posizioni restano
 * in trip-schedule, trip-move, trip-day-start e trip-locations. Logica in trip-itinerary.utils.spec.ts.
 *
 * Viaggio di 5 giorni tra 10 giorni (date vere per le scadenze dei voti); nel browser oggi è il giorno 2 alle 10:00.
 */

interface ItiTrip extends TestTrip { day2: string }

function activity(name: string, extra: Record<string, unknown> = {}) {
  return { name, category: 'monument', address: 'Lisbona', ticketsRequired: false, bookingRequired: false, assignedDay: 2, ...extra };
}

function createItiTrip(): Cypress.Chainable<ItiTrip> {
  return tripWith(['sofia']).then(t => {
    const base = `/api/v1/trips/${t.tripId}`;
    cy.api<any>('admin', 'POST', `${base}/activities`, activity('Castelo', { startTime: '09:00', endTime: '10:00', coordinates: { lat: 38.7139, lng: -9.1335 } }))
      .then(a => cy.api('admin', 'PUT', `${base}/activities/${a.id}`, { ...a, isCompleted: true }));
    // ~1 km dal castello: a piedi.
    cy.api('admin', 'POST', `${base}/activities`, activity('Miradouro', { startTime: '11:00', endTime: '12:00', coordinates: { lat: 38.7193, lng: -9.1427 } }));
    // ~12 km: con i mezzi.
    addPlace('admin', t.tripId, 'Taberna', { category: 'lunch', assignedDay: 2, assignedMeal: 'lunch', startTime: '13:00', endTime: '14:00', coordinates: { lat: 38.6916, lng: -9.2160 } })
      .then(p => cy.api('admin', 'PUT', `${base}/places-to-eat/${p.id}/booking`, { people: 2 }));
    cy.api('admin', 'POST', `${base}/activities`, activity('Sintra', { assignedDay: 3, startTime: '09:10', endTime: '18:00' }));
    addPlace('admin', t.tripId, 'Time Out Market').then(market => {
      cy.api('sofia', 'POST', `${base}/polls`, { kind: 'meal', day: 2, meal: 'dinner', startTime: '20:30', options: [{ placeId: market.id }] });
    });
    const [y, m, d] = inDays(12).split('-').map(Number);
    cy.api('sofia', 'POST', `${base}/polls`, {
      kind: 'poll', title: 'Sintra o Cascais?', day: 3, deadline: new Date(y, m - 1, d, 8, 0).toISOString(),
      options: [{ label: 'Sintra' }, { label: 'Cascais' }],
    });
    cy.api('admin', 'PUT', `${base}/flights`, {
      returnFlight: {
        airline: 'TAP', flightNumber: 'TP832', departureAirport: 'LIS', departureCity: 'Lisbona', departureDateTime: `${inDays(14)}T18:40`,
        arrivalAirport: 'FCO', arrivalCity: 'Roma', arrivalDateTime: `${inDays(14)}T22:30`,
      },
    });
    return cy.wrap<ItiTrip>({ ...t, day2: inDays(11) });
  });
}

function openItinerary(trip: ItiTrip) {
  const [y, m, d] = trip.day2.split('-').map(Number);
  cy.clock(new Date(y, m - 1, d, 10, 0), ['Date']);
  cy.visit(`/trips/${trip.tripId}/itinerario`);
  cy.get('[data-cy="itinerary-day"]').should('be.visible');
}

const stop = (name: string) => cy.contains('.timeline-entry', name);
const dayButton = (n: number) => cy.contains('.day-chip-btn', `Giorno ${n}`);

describe('Itinerario (#231)', () => {
  let trip: ItiTrip;

  before(() => {
    cy.login('admin');
    createItiTrip().then(t => (trip = t));
  });

  beforeEach(() => cy.login('admin'));

  it('giorni del viaggio: si apre su oggi, con tappe, «oggi» e il volo', () => {
    openItinerary(trip);
    cy.get('.day-chip-btn').should('have.length', 5);
    dayButton(2).should('have.attr', 'aria-pressed', 'true').and('contain.text', '3 tappe · oggi');
    dayButton(3).should('contain.text', '1 tappa');
    dayButton(5).should('contain.text', 'volo alle 18:40');
    dayButton(3).click().should('have.attr', 'aria-pressed', 'true');
    cy.contains('.timeline-name', 'Sintra').should('be.visible');
    cy.contains('.timeline-name', 'Castelo').should('not.exist');
  });

  it('la giornata: riepilogo, tappe fatte, dettagli, spostamenti e la cena da decidere in fondo', () => {
    openItinerary(trip);
    cy.get('[data-cy="itinerary-summary"]').should('contain.text', '3 tappe · 1 fatta').invoke('text').should('match', /km a piedi/);
    stop('Castelo').should('have.class', 'timeline-entry--completed').and('contain.text', 'Fatta');
    stop('Taberna').should('contain.text', 'Pranzo').and('contain.text', 'prenotato per 2');
    stop('Miradouro').find('[data-cy="itinerary-leg"]').should('contain.text', 'a piedi');
    stop('Taberna').find('[data-cy="itinerary-leg"]').should('contain.text', 'con i mezzi');
    cy.get('[data-cy="itinerary-day"] ol > li').last().should('have.attr', 'data-cy', 'poll-stop')
      .and('contain.text', 'Cena · da decidere').and('contain.text', '20:30');

    // Si vota dalla riga, come in Oggi.
    cy.get('[data-cy="itinerary-day"] [data-cy="poll-stop"]').within(() => {
      cy.get('button[aria-expanded="false"]').click();
      cy.get('button[aria-label="Vota Time Out Market"]').click();
    });
    cy.toast('Voto registrato.').should('be.visible');
    cy.get('[data-cy="itinerary-day"] [data-cy="poll-stop"]').should('contain.text', 'Hai votato Time Out Market');
    cy.apiUntil('admin', `/api/v1/trips/${trip.tripId}/polls`, (list: any) =>
      expect(list.polls.find((p: any) => p.kind === 'meal').myOptionId).to.be.a('string'));
  });

  it('«Modifica» apre la tappa (#179) e «Aggiungi una tappa» porta alle cose da vedere', () => {
    openItinerary(trip);
    stop('Miradouro').find('button[aria-label="Modifica: Miradouro"]').click();
    cy.dialog('Modifica Attrazione').within(() => {
      cy.get('#act_name').should('have.value', 'Miradouro');
      cy.contains('button', 'Annulla').click();
    });
    cy.get('[data-cy="itinerary-add"]').click();
    shouldBeInSection('Piano');
  });

  it('su desktop l\'anteprima di domani, con il sondaggio da votare; un tocco apre il giorno', () => {
    openItinerary(trip);
    cy.get('[data-cy="itinerary-next"]').should('be.visible').within(() => {
      cy.contains('h2', 'Domani ·');
      cy.contains('button', 'Sintra').should('contain.text', '09:10–18:00');
      cy.contains('button', 'Sintra o Cascais?').should('contain.text', 'Vota').click();
    });
    dayButton(3).should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-cy="itinerary-day"] [data-cy="poll-stop"]').should('contain.text', 'Sintra o Cascais?');
  });

  it('in inglese', () => {
    const [y, m, d] = trip.day2.split('-').map(Number);
    cy.clock(new Date(y, m - 1, d, 10, 0), ['Date']);
    cy.visit(`/trips/${trip.tripId}/itinerario`, { onBeforeLoad: win => win.localStorage.setItem('wb_lang', 'en') });
    cy.contains('.day-chip-btn', 'Day 2').should('contain.text', '3 stops · today');
    cy.get('[data-cy="itinerary-summary"]').should('contain.text', '3 stops · 1 done');
    cy.get('[data-cy="itinerary-add"]').should('contain.text', 'Add a stop');
  });

  it('su telefono: mappa sopra le tappe, niente anteprima, nessuno scorrimento orizzontale', () => {
    cy.viewport('iphone-x');
    openItinerary(trip);
    cy.get('[data-cy="itinerary-next"]').should('not.be.visible');
    cy.get('#trip-map').then($map => cy.get('[data-cy="itinerary-day"]').then($day => {
      expect($map[0].compareDocumentPosition($day[0]) & Node.DOCUMENT_POSITION_FOLLOWING, 'mappa prima delle tappe').to.be.greaterThan(0);
    }));
    stop('Miradouro').find('button[aria-label="Sposta prima: Miradouro"]').should('be.visible');
    cy.document().then(doc => expect(doc.documentElement.scrollWidth).to.be.lte(doc.documentElement.clientWidth));
  });
});

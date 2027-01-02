import { TestTrip, addPlace, inDays, tripWith } from '../support/trip-api';
import { shouldBeInSection } from '../support/trip-sections';
import { openStop, stopDone } from '../support/trip-itinerary';

/**
 * #231 Itinerario in stile Mercato: giorni del viaggio (data, tappe, «oggi», volo), la giornata con «3 tappe ·
 * 1 fatta · km a piedi», spostamenti tra le tappe, la cena «da decidere» (#235) con il voto, «Modifica» (#179),
 * «Aggiungi una tappa» e, su desktop, l'anteprima di domani. #248: tappe a righe compatte con il segno «Fatta» e il
 * menu della riga con le azioni. Ordine, orari, sposta, partenza e posizioni restano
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
    // #248 Righe del design: la fatta ha il segno nel cerchio e l'orario nel dettaglio, le altre l'orario nel cerchio.
    stopDone('Castelo').should('have.attr', 'aria-pressed', 'true').find('.material-symbols-outlined').should('have.text', 'check');
    stop('Castelo').find('.tsr__meta').should('contain.text', '09:00 · Monumento · Fatta');
    stopDone('Miradouro').should('have.attr', 'aria-pressed', 'false').and('contain.text', '11:00');
    stop('Taberna').should('contain.text', 'Pranzo').and('contain.text', 'prenotato per 2');
    // Le azioni non sono più una fila di link sotto ogni tappa: stanno nel menu della riga.
    stop('Taberna').contains('button', 'Orario').should('not.exist');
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
    openStop('Miradouro').find('button[aria-label="Modifica: Miradouro"]').click();
    cy.dialog('Modifica Attrazione').within(() => {
      cy.get('#act_name').should('have.value', 'Miradouro');
      cy.contains('button', 'Annulla').click();
    });
    cy.get('[data-cy="itinerary-add"]').click();
    shouldBeInSection('Piano');
  });

  it('#248 il menu della riga: dettagli e tutte le azioni, una tappa aperta alla volta', () => {
    openItinerary(trip);
    openStop('Taberna').within(() => {
      cy.get('[data-cy="stop-panel"]').should('be.visible');
      cy.get('.timeline-time').should('have.text', '13:00–14:00');
      cy.contains('a', 'Indicazioni').should('have.attr', 'href').and('contain', 'google.com/maps');
      cy.get('button[aria-label="Orario: Taberna"]').should('be.visible');
      cy.get('button[aria-label="Sposta a un altro giorno: Taberna"]').should('be.visible');
      cy.get('button[aria-label="Modifica: Taberna"]').should('be.visible');
      cy.get('button[aria-label="Rimetti tra le idee: Taberna"]').should('be.visible');
      cy.get('button[aria-label="Sposta prima: Taberna"]').should('be.enabled');
      cy.get('button[aria-label="Sposta dopo: Taberna"]').should('be.disabled');
    });
    openStop('Miradouro');
    stop('Taberna').find('[data-cy="stop-menu"]').should('have.attr', 'aria-expanded', 'false');
    stop('Taberna').find('[data-cy="stop-panel"]').should('not.exist');
    // Un altro tocco la chiude.
    stop('Miradouro').find('[data-cy="stop-menu"]').click().should('have.attr', 'aria-expanded', 'false');
    stop('Miradouro').find('[data-cy="stop-panel"]').should('not.exist');
  });

  it('#248 il segno «Fatta»: un tocco la segna fatta (attrazione e locale), un altro la rimette da fare', () => {
    const base = `/api/v1/trips/${trip.tripId}`;
    openItinerary(trip);
    stopDone('Miradouro').should('have.attr', 'aria-label', 'Segna come fatta: Miradouro').click();
    cy.toast('"Miradouro" fatta ✓').should('be.visible');
    stop('Miradouro').should('have.class', 'timeline-entry--completed').and('contain.text', 'Fatta');
    stopDone('Miradouro').should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-cy="itinerary-summary"]').should('contain.text', '3 tappe · 2 fatte');
    cy.apiUntil('admin', base, (t: any) =>
      expect(t.activities.find((a: any) => a.name === 'Miradouro')).to.include({ isCompleted: true, isSkipped: false }));

    stopDone('Taberna').click();
    cy.toast('"Taberna" fatta ✓').should('be.visible');
    cy.apiUntil('admin', base, (t: any) => expect(t.placesToEat.find((p: any) => p.name === 'Taberna')).to.include({ isVisited: true }));

    // Di nuovo da fare: torna com'era (anche per gli altri test).
    stopDone('Miradouro').should('have.attr', 'aria-label', 'Segna di nuovo da fare: Miradouro').click();
    cy.toast('"Miradouro" di nuovo da fare.').should('be.visible');
    stop('Miradouro').should('not.have.class', 'timeline-entry--completed');
    stopDone('Taberna').click();
    cy.get('[data-cy="itinerary-summary"]').should('contain.text', '3 tappe · 1 fatta');
    cy.apiUntil('admin', base, (t: any) => {
      expect(t.activities.find((a: any) => a.name === 'Miradouro')).to.include({ isCompleted: false });
      expect(t.placesToEat.find((p: any) => p.name === 'Taberna')).to.include({ isVisited: false });
    });
  });

  it('#248 se il server rifiuta «Fatta», la tappa torna com\'era con un avviso', () => {
    cy.intercept('PUT', `/api/v1/trips/${trip.tripId}/activities/*`, { statusCode: 503, body: {} }).as('save');
    openItinerary(trip);
    stopDone('Miradouro').click();
    cy.wait('@save');
    cy.toast('Non è stato possibile aggiornare l\'attrazione: modifica annullata.').should('be.visible');
    stop('Miradouro').should('not.have.class', 'timeline-entry--completed');
    stopDone('Miradouro').should('have.attr', 'aria-pressed', 'false');
    cy.get('.toast-container').should('not.contain.text', '"Miradouro" fatta ✓');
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
    stopDone('Miradouro').should('have.attr', 'aria-label', 'Mark as done: Miradouro');
    stop('Castelo').find('.tsr__meta').should('contain.text', '09:00 · Monument · Done');
    openStop('Miradouro').contains('button', 'Time').should('be.visible');
    cy.get('[data-cy="itinerary-add"]').should('contain.text', 'Add a stop');
  });

  it('su telefono: mappa sopra le tappe, niente anteprima, nessuno scorrimento orizzontale', () => {
    cy.viewport('iphone-x');
    openItinerary(trip);
    cy.get('[data-cy="itinerary-next"]').should('not.be.visible');
    cy.get('#trip-map').then($map => cy.get('[data-cy="itinerary-day"]').then($day => {
      expect($map[0].compareDocumentPosition($day[0]) & Node.DOCUMENT_POSITION_FOLLOWING, 'mappa prima delle tappe').to.be.greaterThan(0);
    }));
    stopDone('Miradouro').then($b => {
      const r = $b[0].getBoundingClientRect();
      expect(r.width, 'area di tocco del segno «Fatta»').to.be.at.least(44);
      expect(r.height, 'area di tocco del segno «Fatta»').to.be.at.least(44);
    });
    openStop('Miradouro').find('button[aria-label="Sposta prima: Miradouro"]').should('be.visible');
    stop('Miradouro').contains('a', 'Indicazioni').should('be.visible');
    cy.document().then(doc => expect(doc.documentElement.scrollWidth).to.be.lte(doc.documentElement.clientWidth));
  });
});

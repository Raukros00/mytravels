import { uniq } from '../support/e2e';
import { GROUPS, TRIPS } from '../support/users';
import { openSection, shouldBeInSection } from '../support/trip-sections';
import { foodFilter, foodNames, foodRow, openFoodRow } from '../support/trip-food';
import { activityNames, activityRow, addActivityButton, editLogistics, openActivityRow, planFlights, planHotel, planTransfers } from '../support/trip-plan';

/** Apre il dettaglio di un viaggio cercandolo per titolo tra quelli del gruppo. */
function visitTripByTitle(groupName: string, title: string) {
  return cy.groupByName('admin', groupName).then(group =>
    cy.api<any[]>('admin', 'GET', `/api/v1/trips/group/${group.id}`).then(trips => {
      const trip = trips.find(t => t.title === title);
      expect(trip, `viaggio "${title}"`).to.exist;
      cy.visit(`/trips/${trip.id}`);
      cy.contains('h1', title).should('be.visible');
      return cy.wrap(trip);
    }),
  );
}

/** Attende che il viaggio salvato sul backend soddisfi `assert`. */
function savedTrip(id: string, assert: (trip: any) => void) {
  return cy.apiUntil('admin', `/api/v1/trips/${id}`, assert);
}

/** Attende che le spese salvate sul backend soddisfino `assert`. */
function savedExpenses(id: string, assert: (expenses: any[]) => void) {
  return cy.apiUntil<any[]>('admin', `/api/v1/trips/${id}/expenses`, assert);
}

describe('Dettaglio viaggio – dati demo (sola lettura)', () => {
  beforeEach(() => {
    cy.login('admin');
    visitTripByTitle(GROUPS.esploratori, TRIPS.barcellona);
  });

  it('dopo il ritorno si apre l\'itinerario; Oggi mostra nome e foto, Food e Piano i loro elenchi', () => {
    // Viaggio finito (settembre): /trips/:id porta all'Itinerario.
    shouldBeInSection('Itinerario');
    openSection('Oggi');
    cy.get('.hero-cover-title').should('have.text', TRIPS.barcellona);
    cy.get('[data-cy="live-ended"]').should('be.visible');
    openSection('Food');
    foodNames().should('have.length', 5);
    openSection('Piano');
    activityNames().should('have.length', 6);
  });

  it('l\'itinerario mostra un giorno per ogni data e le tappe del giorno', () => {
    // 15 → 18 settembre: 4 giorni
    cy.get('.day-chip-btn').should('have.length', 4);
    cy.contains('.day-chip-btn', 'Giorno 1').should('have.class', 'day-chip-btn--active');
    cy.contains('.timeline-name', 'Sagrada Família').should('be.visible');
    cy.contains('.timeline-name', 'El Xampanyet').should('be.visible');

    cy.contains('.day-chip-btn', 'Giorno 2').click().should('have.class', 'day-chip-btn--active');
    cy.get('[data-cy="stops-map"] .mmap').should('have.attr', 'aria-label').and('contain', 'Mappa delle tappe del giorno 2');
    cy.contains('h2', /^\s*\S+ 16\s*$/).should('be.visible');
    cy.contains('.timeline-name', 'Museu Picasso').should('be.visible');
    cy.contains('.timeline-name', 'Sagrada Família').should('not.exist');
  });

  it('Food & Drink: elenco, ricerca e filtro per categoria', () => {
    openSection('Food');
    cy.get('[data-cy="food-count"]').should('contain.text', '5 posti in lista');
    foodNames().should('have.length', 5);
    foodFilter('all').should('have.attr', 'aria-pressed', 'true').and('contain.text', 'Tutto · 5');
    cy.get('[data-cy="food-search"]').type('vermouth'); // specialità di Bar Mut
    foodNames().should('have.length', 1).and('have.text', 'Bar Mut');
    cy.get('button[aria-label="Cancella la ricerca"]').click();
    foodNames().should('have.length', 5);
    // Senza posizione del telefono l'ordine è per pasto e poi per nome.
    cy.get('[data-cy="food-order"]').should('contain.text', 'Per pasto');
    // Nessun posto prenotato: il filtro svuota la lista.
    foodFilter('booked').click().should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-cy="food-empty"]').should('contain.text', 'Nessun posto corrisponde');
    foodFilter('all').click();
    foodNames().should('have.length', 5);
  });

  it('Attività: elenco diviso tra da pianificare e già nei giorni, e ricerca', () => {
    openSection('Piano');
    cy.contains('[data-cy="plan-activities"] h3', 'Cose da vedere').should('be.visible');
    activityNames().should('have.length', 6);
    // Le tappe nei giorni restano raggiungibili (con il loro giorno) sotto quelle da pianificare.
    cy.get('[data-cy="plan-count"]').should('contain.text', '6 cose da vedere');
    activityRow('Museu Picasso').find('[data-cy="activity-day"]').should('contain.text', 'Giorno 2');
    cy.get('[data-cy="plan-search"]').type('picasso');
    activityNames().should('have.length', 1).and('have.text', 'Museu Picasso');
    cy.get('button[aria-label="Cancella la ricerca"]').click();
    activityNames().should('have.length', 6);
    cy.get('[data-cy="plan-search"]').type('nessuna-cosa-così');
    cy.get('[data-cy="plan-empty"]').should('contain.text', 'Nessuna cosa da vedere corrisponde');
  });

  it('Logistica: voli, alloggio e trasporti', () => {
    openSection('Piano');
    // Voli, alloggio e spostamenti sono tutti visibili insieme.
    planFlights().find('[data-cy="plan-flight-outbound"]').should('be.visible')
      .and('contain.text', 'Vueling').and('contain.text', 'VY6140');
    planHotel().find('[data-cy="plan-hotel-name"]').should('have.text', 'Hotel Arts Barcelona');
    planHotel().should('contain.text', 'ARTS-2026-BCN');
    planHotel().contains('a', "Indicazioni per l'alloggio").should('have.attr', 'href').and('contain', 'google.com/maps');
    planTransfers().contains('Abbonamenti e pass').should('be.visible');
    planTransfers().should('contain.text', 'T-Casual');
  });

  it('Spese: senza spese mostra lo stato vuoto', () => {
    openSection('Spese');
    cy.contains('Nessuna spesa registrata').should('be.visible');
  });

  it('«Torna ai viaggi» nella testata torna alla lista', () => {
    cy.get('a[aria-label="Torna ai viaggi"]').click();
    cy.location('pathname').should('eq', '/trips');
  });
});

describe('Dettaglio viaggio – modifiche', () => {
  let tripId: string;

  beforeEach(() => {
    cy.login('admin');
    const title = uniq('E2E Dettaglio');
    cy.createTrip('admin', GROUPS.esploratori, { title, startDate: '2027-06-10', endDate: '2027-06-12' }).then(t => {
      tripId = t.id;
      cy.visit(`/trips/${tripId}`);
      cy.contains('h1', title).should('be.visible');
    });
  });

  it('aggiunge un\'attività, la pianifica in un giorno e la rimuove', () => {
    openSection('Piano');
    cy.get('[data-cy="plan-empty"]').should('contain.text', 'Nessuna cosa da vedere');
    addActivityButton().click();

    cy.dialog('Aggiungi Attrazione').within(() => {
      cy.contains('button', 'Salva Attrazione').should('be.disabled');
      cy.get('#act_name').type('Museo Egizio');
      cy.get('#act_category').select('museum');
      cy.get('#act_address').type('Via Accademia delle Scienze, 6');
      cy.contains('.form-label', 'Servono Biglietti?').parent().contains('label', 'Sì').find('input').check();
      cy.get('#act_price').clear().type('18');
      cy.get('#act_hours').type('09:00 - 18:30');
      cy.get('#act_notes').type('Prenotare online.');
      cy.contains('button', 'Salva Attrazione').click();
    });
    cy.get('[role="dialog"]').should('not.exist');
    cy.toast('Attrazione "Museo Egizio" aggiunta!').should('be.visible');

    cy.get('[data-cy="plan-to-plan"]').within(() => {
      activityRow('Museo Egizio').should('contain.text', 'Museo').and('contain.text', 'Biglietto €18');
      activityRow('Museo Egizio').find('[data-cy="activity-day"]').should('not.exist');
    });
    savedTrip(tripId, t => {
      expect(t.activities).to.have.length(1);
      expect(t.activities[0]).to.include({ name: 'Museo Egizio', category: 'museum' });
    });

    // Pianifica nel giorno 2
    openActivityRow('Museo Egizio').contains('button', 'Pianifica').click();
    cy.dialog('Pianifica nel Giorno').within(() => {
      cy.contains('strong', 'Museo Egizio');
      cy.get('select').select('2');
      cy.get('#assign_start').type('10:00');
      cy.get('#assign_end').type('12:00');
      cy.contains('button', 'Conferma').click();
    });
    cy.get('[data-cy="plan-planned"]').within(() => {
      activityRow('Museo Egizio').find('[data-cy="activity-day"]').should('contain.text', 'Giorno 2').and('contain.text', '10:00–12:00');
    });
    cy.get('[data-cy="plan-to-plan"]').should('not.exist');
    savedTrip(tripId, t => expect(t.activities[0]).to.include({ assignedDay: 2, startTime: '10:00', endTime: '12:00', timeSlot: '10:00 - 12:00' }));

    // Compare nell'itinerario del giorno 2
    openSection('Itinerario');
    cy.contains('.day-chip-btn', 'Giorno 2').click();
    cy.contains('.timeline-name', 'Museo Egizio').should('be.visible');

    // Rimozione, dopo conferma
    openSection('Piano');
    cy.on('window:confirm', () => true);
    openActivityRow('Museo Egizio').find('button[aria-label="Elimina attività: Museo Egizio"]').click();
    cy.toast('Attrazione rimossa dal viaggio.').should('be.visible');
    cy.contains('[data-cy="activity-name"]', 'Museo Egizio').should('not.exist');
    savedTrip(tripId, t => expect(t.activities).to.have.length(0));
  });

  it('aggiunge un locale, lo cerca, lo segna prenotato e provato e lo rimuove', () => {
    openSection('Food');
    cy.get('[data-cy="food-empty"]').should('contain.text', 'Nessun posto in lista');
    cy.get('[data-cy="food-add"]').click();

    cy.dialog('Aggiungi Posto Dove Mangiare').within(() => {
      cy.get('#food_name').type('Del Cambio');
      cy.get('#food_category').select('dinner');
      cy.get('#food_price').select('€€€€');
      cy.get('#food_address').type('Piazza Carignano, 2');
      cy.get('#food_specialties').type('Agnolotti del plin');
      cy.contains('button', 'Salva Locale').click();
    });
    cy.toast('Posto "Del Cambio" aggiunto ai ristoranti!').should('be.visible');
    foodNames().should('have.length', 1);
    cy.contains('[data-cy="food-name"]', 'Del Cambio').should('be.visible');
    foodRow('Del Cambio').should('contain.text', 'Cena').and('contain.text', 'Piazza Carignano');
    savedTrip(tripId, t => {
      expect(t.placesToEat).to.have.length(1);
      expect(t.placesToEat[0]).to.include({ name: 'Del Cambio', category: 'dinner', priceRange: '€€€€' });
    });

    cy.get('[data-cy="food-search"]').type('plin');
    foodNames().should('have.length', 1);
    cy.get('[data-cy="food-search"]').clear().type('nessuno');
    foodNames().should('have.length', 0);
    cy.get('button[aria-label="Cancella la ricerca"]').click();

    // Prenotato per 3 e provato (#236): si salvano con i loro endpoint e i filtri li contano.
    openFoodRow('Del Cambio').within(() => {
      cy.contains('Specialità').parent().should('contain.text', 'Agnolotti del plin');
      cy.get('input[type="number"]').clear().type('3');
      cy.contains('button', 'Segna prenotato').click();
    });
    cy.toast('Prenotazione salvata').should('be.visible');
    foodRow('Del Cambio').should('contain.text', 'Prenotato per 3');
    foodFilter('booked').should('contain.text', 'Prenotati · 1');
    cy.apiUntil('admin', `/api/v1/trips/${tripId}/places-to-eat/status`, st => expect(st.places[0]).to.include({ booked: true, bookedFor: 3 }));
    foodRow('Del Cambio').contains('button', 'Segna provato').click();
    cy.toast('Segnato come provato').should('be.visible');
    foodFilter('tried').should('contain.text', 'Provati · 1').click();
    foodNames().should('have.length', 1);
    foodFilter('all').click();
    cy.apiUntil('admin', `/api/v1/trips/${tripId}/places-to-eat/status`, st => expect(st.places[0]).to.include({ tried: true, triedManually: true }));

    cy.on('window:confirm', () => true);
    openFoodRow('Del Cambio').find('button[aria-label="Elimina: Del Cambio"]').click();
    cy.toast('Locale rimosso.').should('be.visible');
    cy.contains('[data-cy="food-name"]', 'Del Cambio').should('not.exist');
    savedTrip(tripId, t => expect(t.placesToEat).to.have.length(0));
  });

  it('salva i dettagli dell\'alloggio', () => {
    openSection('Piano');
    planHotel().should('contain.text', 'Nessun alloggio inserito');
    editLogistics('hotel');

    cy.dialog('Dettagli Alloggio & Hotel').within(() => {
      cy.get('#accom_name').clear().type('Hotel Principi di Piemonte');
      cy.get('#accom_address').clear().type('Via Gobetti, 15, Torino');
      cy.get('input[formControlName="bookingCode"]').clear().type('PDP-777');
      cy.contains('button', 'Salva Alloggio').click();
    });
    cy.toast('Dettagli hotel aggiornati!').should('be.visible');
    planHotel().find('[data-cy="plan-hotel-name"]').should('have.text', 'Hotel Principi di Piemonte');
    planHotel().should('contain.text', 'PDP-777');
    savedTrip(tripId, t => expect(t.accommodation).to.include({ name: 'Hotel Principi di Piemonte', bookingCode: 'PDP-777' }));
  });

  it('salva i voli di andata', () => {
    openSection('Piano');
    planFlights().should('contain.text', 'Nessun volo inserito');
    editLogistics('flights');
    cy.dialog('Dettagli Voli A/R').within(() => {
      cy.get('input[formControlName="outAirline"]').clear().type('ITA Airways');
      cy.get('input[formControlName="outFlightNum"]').clear().type('AZ1415');
      cy.contains('button', 'Salva Voli').click();
    });
    cy.toast('Dettagli voli salvati!').should('be.visible');
    planFlights().find('[data-cy="plan-flight-outbound"]').should('contain.text', 'ITA Airways').and('contain.text', 'AZ1415');
    savedTrip(tripId, t => expect(t.flights?.outboundFlight).to.include({ airline: 'ITA Airways', flightNumber: 'AZ1415' }));
  });

  it('salva le informazioni sui trasporti', () => {
    openSection('Piano');
    planTransfers().should('contain.text', 'Nessuno spostamento inserito');
    editLogistics('transfers');
    cy.dialog('Spostamenti Aeroporto → Hotel').within(() => {
      cy.get('select').first().select('train');
      cy.get('input[formControlName="estimatedDuration"]').clear().type('45 minuti');
      cy.contains('button', 'Salva').click();
    });
    cy.toast('Informazioni spostamenti aeroporto salvate!').should('be.visible');
    savedTrip(tripId, t => expect(t.transfers).to.include({ recommendedOption: 'train', estimatedDuration: '45 minuti' }));
  });

  it('registra una spesa divisa tra i membri, la modifica e la elimina', () => {
    openSection('Spese');
    cy.contains('Nessuna spesa registrata').should('be.visible');
    cy.contains('button', 'Aggiungi spesa').first().click();

    cy.dialog('Aggiungi spesa').within(() => {
      cy.get('#exp_title').type('Cena al Cambio');
      cy.get('#exp_amount').type('90');
      cy.get('#exp_paidBy option:selected').should('contain.text', '(tu)');
      cy.contains('button', 'In parti uguali').should('have.class', 'split-toggle-btn--active');
      cy.contains('button', 'Aggiungi spesa').click();
    });
    cy.toast('Spesa "Cena al Cambio" aggiunta!').should('be.visible');
    cy.get('[data-cy="expense-title"]').should('have.length', 1);
    cy.contains('[data-cy="expense-title"]', 'Cena al Cambio').should('be.visible');
    cy.contains('[data-cy="expense-row"]', 'Cena al Cambio').should('contain.text', 'pagato da te').and('contain.text', 'Food');
    cy.get('[data-cy="expenses-count"]').invoke('text').should('match', /1 spesa\s+·\s+divise in parti uguali/);
    // admin, sofia e marco: 90 € in tre, admin ha anticipato tutto → gli altri devono 30 € a testa
    cy.contains('h3', 'Chi deve a chi').should('be.visible');
    cy.contains('[data-cy="debt-row"]', /Sofia ti deve 30\s€/).should('be.visible');
    cy.contains('[data-cy="debt-row"]', /Marco ti deve 30\s€/).should('be.visible');
    cy.get('[data-cy="expenses-hero"]').invoke('text').should('match', /Ti devono\s*60\s€\s*da 2 persone/);
    cy.get('[data-cy="tile-total"]').invoke('text').should('match', /90\s€\s*spesi in tutto/);
    cy.get('[data-cy="tile-per-person"]').invoke('text').should('match', /30\s€\s*a testa finora/);
    cy.get('[data-cy="tile-food"]').should('contain.text', 'il 100%');
    savedExpenses(tripId, e => {
      expect(e).to.have.length(1);
      expect(e[0]).to.include({ title: 'Cena al Cambio', amount: 90 });
    });

    // Modifica
    cy.get('button[aria-label="Modifica spesa"]').click();
    cy.dialog('Modifica spesa').within(() => {
      cy.get('#exp_amount').clear().type('120');
      cy.contains('button', 'Salva modifiche').click();
    });
    cy.toast('Spesa aggiornata!').should('be.visible');
    cy.contains('[data-cy="expense-row"]', 'Cena al Cambio').find('[data-cy="expense-amount"]').invoke('text').should('match', /^120\s€$/);
    savedExpenses(tripId, e => expect(e[0].amount).to.eq(120));

    // Eliminazione, dopo conferma
    cy.on('window:confirm', msg => {
      expect(msg).to.contain('Cena al Cambio');
      return true;
    });
    cy.get('button[aria-label="Elimina"]').click();
    cy.toast('Spesa rimossa.').should('be.visible');
    cy.contains('Nessuna spesa registrata').should('be.visible');
    savedExpenses(tripId, e => expect(e).to.have.length(0));
  });

  it('condividi (menu della testata e foto di Oggi) copia il link del viaggio', () => {
    cy.window().then(win => {
      cy.stub(win.navigator.clipboard, 'writeText').as('copy').resolves();
    });
    cy.get('button[aria-label="Menu del viaggio"]').should('have.attr', 'aria-expanded', 'false').click();
    cy.get('[role="dialog"]').contains('button', 'Condividi il link').click();
    cy.get('@copy').should('have.been.calledWithMatch', `/trips/${tripId}`);
    cy.toast('Link del viaggio copiato negli appunti!').should('be.visible');

    // Prima della partenza Oggi mostra la foto di copertina con condividi.
    openSection('Oggi');
    cy.get('[data-cy="live-not-started"]').should('be.visible');
    cy.get('.hero-share-btn').click();
    cy.get('@copy').should('have.been.calledTwice');
  });
});

describe('Dettaglio viaggio – non trovato', () => {
  it('per un id inesistente mostra la pagina "Viaggio non trovato"', () => {
    cy.login('admin');
    cy.visit('/trips/id-che-non-esiste');
    cy.contains('h2', 'Viaggio non trovato').should('be.visible');
    cy.contains('button', 'Torna ai viaggi').click();
    cy.location('pathname').should('eq', '/trips');
  });
});

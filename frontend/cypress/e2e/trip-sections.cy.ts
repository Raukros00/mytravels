import { uniq } from '../support/e2e';
import { GROUPS, USERS } from '../support/users';
import { SECTIONS_NAV, openSection, shouldBeInSection } from '../support/trip-sections';

/**
 * #227 Struttura del viaggio (Mercato): testata, sezioni con le loro rotte (`/trips/:id/oggi|itinerario|food|
 * spese|gruppo|piano`), foglio «+» e compatibilità con i link vecchi (`?tab=`, `/trips/:id/live`).
 * Su telefono (barra in basso e menu della testata) vedi mobile.cy.ts; la guida di Oggi vedi trip-live.cy.ts.
 * Desktop (viewport predefinito).
 */
describe('Viaggio – sezioni e testata (#227)', () => {
  let tripId: string;
  let title: string;

  beforeEach(() => {
    cy.login('admin');
    title = uniq('E2E Sezioni');
    // Viaggio futuro: prima della partenza /trips/:id apre l'Itinerario.
    cy.createTrip('admin', GROUPS.esploratori, { title, startDate: '2027-06-10', endDate: '2027-06-12' })
      .then(t => { tripId = t.id; });
  });

  it('le schede Oggi · Itinerario · Food · Spese · Gruppo · Piano cambiano sezione e indirizzo', () => {
    cy.visit(`/trips/${tripId}`);
    shouldBeInSection('Itinerario');
    cy.get(`${SECTIONS_NAV} a:visible`).then($tabs => {
      expect([...$tabs].map(a => a.textContent!.trim())).to.deep.eq(['Oggi', 'Itinerario', 'Food', 'Spese', 'Gruppo', 'Piano']);
    });
    // La barra in basso dell'app (e quella del viaggio) è solo per il telefono.
    cy.get('nav[aria-label="Navigazione"]').should('not.exist');
    cy.get('app-tab-bar').should('not.be.visible');

    openSection('Food');
    cy.contains('[data-cy="trip-food"] h2', 'Food').should('be.visible');
    cy.get('[data-cy="food-count"]').should('contain.text', '0 posti in lista');
    openSection('Spese');
    cy.contains('Nessuna spesa registrata').should('be.visible');
    openSection('Gruppo');
    // Chi ha creato il viaggio lo organizza (#237); il ruolo arriva da GET …/crew.
    cy.contains('[data-cy="crew-member"]', USERS.admin.name).should('contain.text', 'Organizza il viaggio');
    openSection('Piano');
    cy.contains('[data-cy="trip-plan"] h2', 'Piano').should('be.visible');
    cy.contains('[data-cy="plan-logistics"] h3', 'Logistica').should('be.visible');
    cy.contains('[data-cy="plan-activities"] h3', 'Cose da vedere').should('be.visible');
    openSection('Oggi');
    cy.contains('.hero-cover-title', title).should('be.visible');

    // Indietro nel browser: la sezione precedente.
    cy.go('back');
    shouldBeInSection('Piano');
  });

  it('i link vecchi portano alla sezione giusta: ?tab= e la guida /live', () => {
    const cases: Array<[string, string]> = [
      ['food', 'food'], ['expenses', 'spese'], ['activities', 'piano'], ['flights', 'piano'], ['itinerary', 'itinerario'],
    ];
    for (const [tab, section] of cases) {
      cy.visit(`/trips/${tripId}?tab=${tab}`);
      cy.location('pathname').should('eq', `/trips/${tripId}/${section}`);
      cy.location('search').should('eq', '');
    }
    // La guida di prima (push, homepage) è la sezione Oggi: prima della partenza nome e foto.
    cy.visit(`/trips/${tripId}/live`);
    cy.location('pathname').should('eq', `/trips/${tripId}/oggi`);
    cy.get('[data-cy="live-not-started"]').should('be.visible');
    // Una sezione che non esiste non apre il viaggio.
    cy.visit(`/trips/${tripId}/altro`);
    cy.location('pathname').should('eq', '/trips');
  });

  it('la testata: nome, giorni alla partenza, il gruppo, «Apri la mappa» e «Aggiungi»', () => {
    cy.visit(`/trips/${tripId}/spese`);
    cy.contains('h1', title).should('be.visible');
    cy.get('[data-cy="trip-header-meta"]').invoke('text').should('match', /^Tra \d+ giorni · 10 – 12 giu$/);

    // Gli avatar portano alla sezione Gruppo.
    cy.get('a[aria-label^="Il gruppo: "]').should('have.attr', 'aria-label').and('contain', USERS.admin.name);
    cy.get('a[aria-label^="Il gruppo: "]').click();
    shouldBeInSection('Gruppo');

    // «Apri la mappa»: la mappa del giorno nell'Itinerario.
    cy.get('button[aria-label="Apri la mappa"]').click();
    shouldBeInSection('Itinerario');
    cy.get('#trip-map').should('be.visible').find('.leaflet-container').should('exist');

    // «Aggiungi»: lo stesso foglio del + su telefono; «Posto da mangiare» apre la modale di sempre.
    cy.get('app-trip-header').contains('button', 'Aggiungi').click();
    cy.dialog('Aggiungi al viaggio').within(() => {
      cy.contains('button', 'Spesa').should('be.visible');
      cy.contains('button', 'Tappa').should('be.visible');
      cy.contains('button', 'Posto da mangiare').click();
    });
    cy.dialog('Aggiungi Posto Dove Mangiare').within(() => {
      cy.get('#food_name').type('Del Cambio');
      cy.contains('button', 'Salva Locale').click();
    });
    cy.toast('Posto "Del Cambio" aggiunto ai ristoranti!').should('be.visible');
    cy.apiUntil('admin', `/api/v1/trips/${tripId}`, t => expect(t.placesToEat.map((p: any) => p.name)).to.deep.eq(['Del Cambio']));
    // Si resta nella sezione in cui si era.
    shouldBeInSection('Itinerario');

    // Il menu della testata: su desktop solo le azioni (Gruppo e Piano sono schede).
    cy.get('button[aria-label="Menu del viaggio"]').click();
    cy.dialog('Il viaggio').within(() => {
      cy.contains('button', 'Modifica il viaggio').should('be.visible');
      cy.contains('button', 'Condividi il link').should('be.visible');
      cy.contains('a', 'Gruppo').should('not.be.visible');
      cy.get('button[aria-label="Chiudi"]').click();
    });
    cy.get('[role="dialog"]').should('not.exist');
  });

  it('in inglese sezioni e testata sono tradotte', () => {
    cy.visit(`/trips/${tripId}/food`, { onBeforeLoad: win => win.localStorage.setItem('wb_lang', 'en') });
    cy.get('nav[aria-label="Trip sections"] a:visible').then($tabs => {
      expect([...$tabs].map(a => a.textContent!.trim())).to.deep.eq(['Today', 'Itinerary', 'Food', 'Expenses', 'Group', 'Plan']);
    });
    cy.get('nav[aria-label="Trip sections"] a[aria-current="page"]:visible').should('have.text', 'Food');
    cy.get('[data-cy="trip-header-meta"]').invoke('text').should('match', /^In \d+ days · 10 – 12 Jun$/);
    cy.get('a[aria-label="Back to trips"]').should('be.visible');
  });
});

import { uniq } from '../support/e2e';
import { GROUPS } from '../support/users';
import { openSection, openSectionFromMenu } from '../support/trip-sections';
import { activityNames } from '../support/trip-plan';

/**
 * #183 "Suggerisci cosa visitare": luoghi reali attorno alla destinazione (Wikipedia finta in e2e/api-stubs.py,
 * voci vicino a Marsala), scelti e ordinati da Claude (finto: cantine per prime, più un id inventato e un doppione
 * che il backend deve scartare). Senza Claude (servizio fuori uso) l'ordine è per importanza.
 */
const MARSALA = { lat: 37.79823, lng: 12.43601 };
const STUBS = 'http://127.0.0.1:18090';

function createTrip(extra: Record<string, unknown> = {}) {
  const title = uniq('E2E Suggerimenti');
  return cy.createTrip('admin', GROUPS.esploratori, {
    title, destination: 'Marsala', country: 'Italia', destinationLat: MARSALA.lat, destinationLng: MARSALA.lng, ...extra,
  }).then(trip => cy.wrap({ id: trip.id as string, title }));
}

function rawApi(user: 'admin' | 'giulia', url: string) {
  return cy.apiToken(user).then(token =>
    cy.request({ url, failOnStatusCode: false, headers: { Authorization: `Bearer ${token}` } }));
}

function fail(service = '') {
  cy.request(`${STUBS}/__fail${service ? `?service=${service}` : ''}`);
}

describe('Suggerimenti – API', () => {
  afterEach(() => fail());

  it('solo luoghi reali da visitare, scelti da Claude; niente id inventati, doppioni, strade, stazioni, eventi', () => {
    // Il backend tiene in cache per coordinate arrotondate a 0,01°: ogni test ha le sue, niente risultati condivisi.
    createTrip({ destinationLat: 37.80, destinationLng: 12.44 }).then(trip => {
      cy.api('admin', 'GET', `/api/v1/trips/${trip.id}/suggestions`).then((res: any) => {
        expect(res.enabled).to.eq(true);
        expect(res.ranking).to.eq('ai');
        const names = res.places.map((p: any) => p.name);
        // Le cantine per prime (scelta di Claude), poi gli altri.
        expect(names[0]).to.eq('Cantine Florio');
        expect(res.places[0].category).to.eq('experience');
        expect(names).to.include.members(['Mozia', 'Duomo di Marsala', 'Museo archeologico Baglio Anselmi', 'Porta Garibaldi (Marsala)']);
        // Scartati prima di arrivare a Claude: la città stessa, una strada, una stazione, un evento storico.
        expect(names).not.to.include.members(['Marsala', 'Via Garibaldi (Marsala)', 'Stazione di Marsala', 'Assedio di Lilibeo']);
        // Nessun id inventato da Claude, nessun doppione.
        expect(res.places.map((p: any) => p.id)).not.to.include('Q999999');
        expect(new Set(names).size).to.eq(names.length);
        const mozia = res.places.find((p: any) => p.name === 'Mozia');
        expect(mozia.description).to.contain('antica città fenicia');
        expect(mozia.sourceUrl).to.match(/\/wiki\/Mozia$/);
        expect(mozia).to.include({ lat: 37.8672, lng: 12.4686 });
      });
      cy.request(`${STUBS}/__state`).its('body.anthropic').then((calls: any[]) => {
        const last = calls[calls.length - 1];
        expect(last.model).to.eq('claude-haiku-5-5');
        expect(last.outputConfig.effort).to.eq('low');
        expect(last.outputConfig.format.type).to.eq('json_schema');
        // A Claude vanno solo i candidati filtrati, ordinati per importanza.
        expect(last.candidates).to.deep.eq(['Q2', 'Q4', 'Q6', 'Q8', 'Q9', 'Q10']);
      });
    });
  });

  it('con Claude fuori uso: ordine per importanza, solo luoghi riconoscibili; i luoghi già nel viaggio non tornano', () => {
    fail('anthropic');
    createTrip({ destinationLat: 37.81, destinationLng: 12.44 }).then(trip => {
      cy.api('admin', 'POST', `/api/v1/trips/${trip.id}/activities`, {
        name: 'Duomo di Marsala', category: 'monument', address: '', ticketsRequired: false, bookingRequired: false,
      });
      cy.api('admin', 'GET', `/api/v1/trips/${trip.id}/suggestions`).then((res: any) => {
        expect(res.ranking).to.eq('popularity');
        const names = res.places.map((p: any) => p.name);
        expect(names[0]).to.eq('Mozia');
        expect(names).to.include('Museo archeologico Baglio Anselmi');
        expect(names).not.to.include('Duomo di Marsala');
      });
    });
  });

  it('senza coordinate della destinazione la lista è vuota; Wikipedia fuori uso non è un errore', () => {
    createTrip({ destinationLat: null, destinationLng: null }).then(trip => {
      cy.api('admin', 'GET', `/api/v1/trips/${trip.id}/suggestions`).its('places').should('have.length', 0);
    });
    fail('wikipedia');
    createTrip({ destinationLat: 37.82, destinationLng: 12.44 }).then(trip => {
      cy.api('admin', 'GET', `/api/v1/trips/${trip.id}/suggestions`).its('places').should('have.length', 0);
    });
  });

  it('chi non è nel gruppo riceve 404', () => {
    createTrip().then(trip => {
      rawApi('giulia', `/api/v1/trips/${trip.id}/suggestions`).its('status').should('eq', 404);
    });
  });
});

describe('Suggerimenti – interfaccia', () => {
  beforeEach(() => cy.login('admin'));
  afterEach(() => fail());

  it('si scelgono i luoghi e diventano attività nel backlog con posizione e fonte', () => {
    createTrip({ destinationLat: 37.83, destinationLng: 12.44 }).then(trip => {
      cy.visit(`/trips/${trip.id}`);
      cy.contains('h1', trip.title).should('be.visible');
      openSection('Piano');
      cy.contains('button', 'Suggerisci cosa visitare').click();
      cy.dialog('Cosa visitare a Marsala').within(() => {
        cy.contains('Scelti con l\'intelligenza artificiale').should('be.visible');
        cy.get('.sugg-item').first().should('contain', 'Cantine Florio');
        // I primi 5 già spuntati.
        cy.get('.sugg-item input:checked').should('have.length', 5);
        cy.contains('button', 'Aggiungi 5 attività').should('be.enabled');
        cy.contains('button', 'Seleziona tutti').click();
        cy.get('.sugg-item input:not(:checked)').should('have.length', 0);
        cy.contains('button', 'Deseleziona tutti').click();
        cy.contains('button', 'Aggiungi 0 attività').should('be.disabled');
        cy.contains('.sugg-item', 'Mozia').find('input').check();
        cy.contains('.sugg-item', 'Cantine Florio').find('input').check();
        cy.contains('.sugg-item', 'Mozia').find('a').should('have.attr', 'href').and('match', /\/wiki\/Mozia$/);
        cy.contains('button', 'Aggiungi 2 attività').click();
      });
      cy.toast('2 attività aggiunte al viaggio!').should('be.visible');
      // Aggiunte tra le cose da pianificare (senza giorno).
      cy.get('[data-cy="plan-to-plan"]').within(() => {
        activityNames().should('have.length', 2);
        cy.contains('[data-cy="activity-name"]', 'Mozia').should('be.visible');
      });
      cy.apiUntil('admin', `/api/v1/trips/${trip.id}`, t => {
        const names = t.activities.map((a: any) => a.name).sort();
        expect(names).to.deep.eq(['Cantine Florio', 'Mozia']);
        const mozia = t.activities.find((a: any) => a.name === 'Mozia');
        expect(mozia).to.include({ category: 'monument' });
        expect(mozia.assignedDay ?? null).to.eq(null);
        expect(mozia.coordinates).to.deep.eq({ lat: 37.8672, lng: 12.4686 });
        expect(mozia.notes).to.contain('antica città fenicia').and.contain('Fonte: Wikipedia (CC BY-SA)');
      });

      // Riaperta: i luoghi aggiunti non vengono più proposti.
      cy.contains('button', 'Suggerisci cosa visitare').click();
      cy.dialog('Cosa visitare a Marsala').within(() => {
        cy.get('.sugg-item').should('have.length.greaterThan', 0);
        cy.contains('.sugg-item', 'Mozia').should('not.exist');
        cy.contains('button', 'Annulla').click();
      });
    });
  });

  it('senza destinazione scelta dall\'elenco spiega cosa fare; su mobile la lista sta nello schermo', () => {
    cy.viewport('iphone-x');
    createTrip({ destinationLat: null, destinationLng: null }).then(trip => {
      cy.visit(`/trips/${trip.id}`);
      // Su telefono Piano è nel menu della testata.
      openSectionFromMenu('Piano');
      cy.contains('button', 'Suggerisci cosa visitare').click();
      cy.contains('[role="status"]', 'serve una destinazione scelta dall\'elenco delle città').should('be.visible');
      cy.contains('button', 'Annulla').click();
    });
    createTrip({ destinationLat: 37.84, destinationLng: 12.44 }).then(trip => {
      cy.visit(`/trips/${trip.id}`);
      openSectionFromMenu('Piano');
      cy.contains('button', 'Suggerisci cosa visitare').click();
      cy.get('.sugg-item').should('have.length.greaterThan', 0);
      cy.document().then(doc => {
        expect(doc.documentElement.scrollWidth, 'nessuno scorrimento orizzontale').to.be.at.most(doc.documentElement.clientWidth);
      });
    });
  });

  it('se il servizio non risponde: messaggio e "Riprova"', () => {
    createTrip({ destinationLat: 37.79, destinationLng: 12.44 }).then(trip => {
      // Solo la prima chiamata fallisce.
      cy.intercept({ method: 'GET', url: `/api/v1/trips/${trip.id}/suggestions`, times: 1 }, { statusCode: 503, body: {} }).as('fail');
      cy.visit(`/trips/${trip.id}`);
      openSection('Piano');
      cy.contains('button', 'Suggerisci cosa visitare').click();
      cy.wait('@fail');
      cy.contains('[role="alert"]', 'Non sono riuscito a recuperare i suggerimenti').should('be.visible');
      cy.intercept('GET', `/api/v1/trips/${trip.id}/suggestions`).as('ok');
      cy.contains('button', 'Riprova').click();
      cy.wait('@ok');
      cy.get('.sugg-item').should('have.length.greaterThan', 0);
    });
  });
});

import { uniq } from '../support/e2e';
import { GROUPS } from '../support/users';

/**
 * #194 Stati della home «I tuoi viaggi»: primo accesso, caricamento, offline ed errore di caricamento.
 * Offline ed errore si simulano con `cy.intercept`: `forceNetworkError` (telefono senza rete, come in
 * trip-offline.cy.ts) e risposte 500. Le regole su quale stato mostrare hanno i test unitari
 * (`homeView`, `combineLoad` in src/app/features/trips/trip-list/trip-home.utils.spec.ts).
 */

type Credentials = { email: string; password: string };

/** Rete simulata: true = backend irraggiungibile. */
let offline = false;

/** Intercetta tutte le chiamate al backend: con `offline` vero falliscono come senza rete. */
function simulateNetwork() {
  offline = false;
  const handler = (req: { reply: (r: { forceNetworkError: boolean }) => void }) => {
    if (offline) req.reply({ forceNetworkError: true });
  };
  cy.intercept('/api/**', handler);
  cy.intercept('/auth/**', handler);
}

/** Nuovo utente, senza gruppi né viaggi. */
function freshUser(): Cypress.Chainable<Credentials> {
  const email = `e2e.stati.${Date.now()}${Math.floor(Math.random() * 1000)}@example.com`;
  const user = { email, password: 'Segreta123!' };
  cy.request('POST', '/auth/register', {
    firstName: 'Primo', lastName: 'Accesso', birthDate: '1990-01-01', email, password: user.password, avatar: '🎒', color: '#10b981'
  });
  return cy.wrap(user);
}

describe('Viaggi – primo accesso (#194)', () => {
  it('senza gruppi: «Crea un viaggio», «Ho un codice» e i suggerimenti per cominciare', () => {
    cy.viewport('iphone-x');
    freshUser().then(user => {
      cy.login(user);
      cy.visit('/trips');
      cy.get('[data-cy="trips-empty"]').should('be.visible').within(() => {
        cy.contains('h2', 'Il primo viaggio parte da qui').should('be.visible');
        cy.contains('a', 'Crea il tuo gruppo').should('have.attr', 'href', '/groups');
        cy.contains('a', 'Cerca ispirazione in Esplora').should('have.attr', 'href', '/explore');
        cy.contains('button', 'Ho un codice').should('be.visible');
        cy.contains('a', 'Crea un viaggio').click();
      });
      cy.location('pathname').should('eq', '/trips/new');
    });
  });

  it('«Ho un codice» apre il foglio del codice d\'invito e porta alla pagina dell\'invito', () => {
    cy.viewport('iphone-x');
    freshUser().then(user => {
      cy.login(user);
      cy.visit('/trips');
      cy.contains('[data-cy="trips-empty"] button', 'Ho un codice').click();
      cy.get('[role="dialog"]').should('be.visible').within(() => {
        cy.contains('h2', 'Hai un codice?').should('be.visible');
        cy.contains('button', 'Continua').should('be.disabled');
        cy.get('input').should('have.css', 'font-size', '16px').type('ab12 cd');
        cy.contains('button', 'Continua').click();
      });
      cy.location('pathname').should('eq', '/join/AB12CD');
    });
  });

  it('con un gruppo ma senza viaggi non suggerisce di creare il gruppo', () => {
    freshUser().then(user => {
      cy.createGroup(user, uniq('E2E Stati'));
      cy.login(user);
      cy.visit('/trips');
      cy.get('[data-cy="trips-empty"]').should('be.visible');
      cy.contains('Cerca ispirazione in Esplora').should('be.visible');
      cy.contains('Crea il tuo gruppo').should('not.exist');
    });
  });
});

describe('Viaggi – caricamento ed errore (#194)', () => {
  beforeEach(() => cy.login('admin'));

  it('mostra gli scheletri finché gruppi e viaggi non arrivano', () => {
    cy.viewport('iphone-x');
    cy.intercept('GET', '/api/v1/groups', req => {
      req.continue(res => {
        res.setDelay(1500);
      });
    }).as('groups');
    cy.visit('/trips');
    cy.get('[data-cy="trips-loading"]').should('be.visible')
      .and('have.attr', 'role', 'status')
      .and('have.attr', 'aria-label', 'Caricamento dei viaggi');
    cy.get('[data-cy="trips-empty"]').should('not.exist');
    cy.wait('@groups');
    cy.get('.th-grid').should('be.visible');
    cy.get('[data-cy="trips-loading"]').should('not.exist');
  });

  it('se il caricamento fallisce mostra l\'errore; «Riprova» carica i viaggi', () => {
    let fail = true;
    cy.intercept('GET', '/api/v1/groups', req => {
      if (fail) req.reply({ statusCode: 500, body: { message: 'Errore simulato' } });
    });
    cy.visit('/trips');
    cy.get('[data-cy="trips-error"]').should('be.visible').within(() => {
      cy.contains('Errore di caricamento').should('be.visible');
      cy.contains('h2', 'Non riusciamo a caricare i viaggi').should('be.visible');
      cy.contains('È un problema nostro, non tuo.').should('be.visible');
    });
    cy.get('[data-cy="trips-empty"]').should('not.exist');

    cy.then(() => (fail = false));
    cy.contains('[data-cy="trips-error"] button', 'Riprova').click();
    cy.get('.th-grid').should('be.visible');
    cy.get('[data-cy="trips-error"]').should('not.exist');
  });

  it('con i viaggi salvati, un aggiornamento fallito li lascia visibili con un avviso e «Riprova»', () => {
    let fail = false;
    cy.intercept('GET', '/api/v1/trips/group/*', req => {
      if (fail) req.reply({ statusCode: 500, body: { message: 'Errore simulato' } });
    });
    cy.visit('/trips');
    cy.get('.th-grid').should('be.visible');

    // Nuova apertura con i viaggi in cache e il server in errore.
    cy.then(() => (fail = true));
    cy.reload();
    cy.get('.th-grid').should('be.visible');
    cy.get('[data-cy="trips-refresh-error"]').should('be.visible')
      .and('have.attr', 'role', 'alert')
      .and('contain.text', 'Non riusciamo ad aggiornare i viaggi');

    cy.then(() => (fail = false));
    cy.contains('[data-cy="trips-refresh-error"] button', 'Riprova').click();
    cy.get('[data-cy="trips-refresh-error"]').should('not.exist');
    cy.get('.th-grid').should('be.visible');
  });
});

describe('Viaggi – offline (#194)', () => {
  let proposal: string;

  beforeEach(() => {
    proposal = uniq('E2E Proposta offline');
    cy.createTrip('admin', GROUPS.esploratori, { title: proposal, decision: 'proposal', startDate: '2035-05-01', endDate: '2035-05-03' });
    cy.login('admin');
    simulateNetwork();
  });

  it('i viaggi salvati restano visibili con l\'ora dell\'ultimo salvataggio; per votare serve la connessione', () => {
    cy.viewport('iphone-x');
    cy.visit('/trips');
    cy.contains('a[app-list-row]', proposal).should('be.visible');
    cy.get('[data-cy="trips-offline"]').should('not.exist');

    // Riapertura senza rete: dati dal dispositivo.
    cy.then(() => (offline = true));
    cy.reload();
    cy.get('[data-cy="trips-offline"]').should('be.visible')
      .invoke('text').should('match', /Sei offline\. Vedi i dati salvati alle \d{2}:\d{2}\./);
    cy.get('.th-grid').should('be.visible');
    cy.get('[data-cy="proposal-offline"]').should('have.length.greaterThan', 0);
    cy.contains('[data-cy="proposal-offline"]', proposal).should('be.visible')
      .and('contain.text', 'Per votare serve la connessione')
      .and('match', 'div');
    cy.contains('a[app-list-row]', proposal).should('not.exist');

    // «Riprova» senza rete: resta offline.
    cy.contains('[data-cy="trips-offline"] button', 'Riprova').click();
    cy.get('[data-cy="trips-offline"]').should('be.visible');

    // Torna la rete: «Riprova» aggiorna e il banner sparisce, il voto torna disponibile.
    cy.then(() => (offline = false));
    cy.contains('[data-cy="trips-offline"] button', 'Riprova').click();
    cy.get('[data-cy="trips-offline"]').should('not.exist');
    cy.contains('a[app-list-row]', proposal).should('be.visible').and('contain.text', 'Vota');
  });

  it('senza rete e senza viaggi salvati mostra l\'errore offline; «Riprova» carica quando torna la rete', () => {
    cy.then(() => (offline = true));
    cy.visit('/trips');
    cy.get('[data-cy="trips-error"]').should('be.visible').within(() => {
      cy.contains('Sei offline').should('be.visible');
      cy.contains('h2', 'Senza connessione non vediamo i viaggi').should('be.visible');
    });
    cy.then(() => (offline = false));
    cy.contains('[data-cy="trips-error"] button', 'Riprova').click();
    cy.get('.th-grid').should('be.visible');
    cy.contains('a[app-list-row]', proposal).should('exist');
  });
});
